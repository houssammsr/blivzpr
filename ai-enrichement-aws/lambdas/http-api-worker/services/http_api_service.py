"""
HTTP API Service for executing HTTP requests with template variable substitution
Handles SSRF protection, timeouts, response extraction, and rate limiting
"""

import logging
import re
import json
import asyncio
from typing import Dict, Any, Optional, List
from urllib.parse import urlparse, urlencode, parse_qs, urlunparse

import httpx

from utils.errors import HttpApiError, SSRFError, RateLimitError
from utils.ssrf import validate_url, is_host_allowed
from utils.constants import get_config

logger = logging.getLogger(__name__)


_PLACEHOLDER_PATTERN = re.compile(r'\{\{\s*([^}]+?)\s*\}\}')


def _unwrap_value_wrapper(value: Any) -> Any:
    if isinstance(value, dict) and 'value' in value and set(value.keys()).issubset({'value', 'sources'}):
        return value.get('value')
    return value


def _maybe_parse_json(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    s = value.strip()
    if not s:
        return value
    if not (s.startswith('{') or s.startswith('[')):
        return value
    try:
        return json.loads(s)
    except Exception:
        return value


def _stringify_template_value(value: Any) -> str:
    value = _unwrap_value_wrapper(value)
    value = _maybe_parse_json(value)
    if value is None:
        return ''
    if isinstance(value, (dict, list)):
        try:
            return json.dumps(value, ensure_ascii=False)
        except Exception:
            return str(value)
    return str(value)


def _get_value_at_path(root: Any, path: List[str]) -> Any:
    current = _unwrap_value_wrapper(root)
    current = _maybe_parse_json(current)

    for segment in path:
        if current is None:
            return None

        if isinstance(current, list):
            try:
                idx = int(segment)
            except Exception:
                return None
            if idx < 0 or idx >= len(current):
                return None
            current = current[idx]
            current = _unwrap_value_wrapper(current)
            current = _maybe_parse_json(current)
            continue

        if isinstance(current, dict):
            if segment in current:
                current = current.get(segment)
                current = _unwrap_value_wrapper(current)
                current = _maybe_parse_json(current)
                continue
            return None

        return None

    return current


def _candidate_base_keys(base: str) -> List[str]:
    b = (base or '').strip()
    if not b:
        return []

    slug = re.sub(r'[^a-zA-Z0-9]+', '_', b).strip('_')
    snake = b.lower().replace(' ', '_')
    snake2 = b.replace(' ', '_')
    return [
        b,
        slug,
        slug.lower(),
        snake,
        snake2,
        snake2.lower(),
        b.lower(),
    ]


def _resolve_placeholder_value(placeholder: str, row_data: Dict[str, Any], template_variables: Dict[str, Any]) -> Any:
    raw = (placeholder or '').strip()
    if not raw:
        return ''

    if raw in (template_variables or {}):
        return template_variables.get(raw)

    if '.' in raw:
        base, rest = raw.split('.', 1)
        path = [p for p in rest.split('.') if p != '']
    else:
        base, path = raw, []

    template_variables = template_variables or {}
    base_value: Any = None

    if base in template_variables:
        base_value = template_variables.get(base)
    else:
        for candidate in _candidate_base_keys(base):
            if candidate in row_data:
                base_value = row_data.get(candidate)
                break

    if not path:
        return base_value
    return _get_value_at_path(base_value, path)

# Default configuration
DEFAULT_TIMEOUT_SECONDS = 30
DEFAULT_MAX_RESPONSE_SIZE = 10 * 1024 * 1024  # 10MB
DEFAULT_MAX_REDIRECTS = 5


class HttpApiService:
    """
    Service for executing HTTP API requests with template substitution and safety controls
    """
    
    def __init__(self):
        self.timeout = int(get_config('HTTP_API_TIMEOUT_SECONDS', str(DEFAULT_TIMEOUT_SECONDS)))
        self.max_response_size = int(get_config('HTTP_API_MAX_RESPONSE_SIZE', str(DEFAULT_MAX_RESPONSE_SIZE)))
        self.max_redirects = int(get_config('HTTP_API_MAX_REDIRECTS', str(DEFAULT_MAX_REDIRECTS)))
    
    async def execute_request(
        self,
        http_config: Dict[str, Any],
        row_data: Dict[str, Any],
        template_variables: Dict[str, str],
        connection_data: Optional[Dict[str, Any]] = None,
        decrypted_secret: Optional[str] = None
    ) -> Any:
        """
        Execute an HTTP request with template substitution and safety controls
        
        Args:
            http_config: HTTP request configuration (method, urlTemplate, headers, query, body, etc.)
            row_data: Row data for template substitution
            template_variables: Pre-resolved template variables
            connection_data: Optional connection metadata (for auth injection)
            decrypted_secret: Decrypted API key/token from connection
            
        Returns:
            Extracted response data based on response config
        """
        
        method = http_config.get('method', 'GET').upper()
        url_template = http_config.get('urlTemplate', '')
        headers_template = http_config.get('headers', {})
        query_template = http_config.get('query', {})
        body_template = http_config.get('bodyTemplate')
        response_config = http_config.get('response', {'mode': 'raw_json'})
        remove_empty_fields = http_config.get('removeEmptyFields', False)
        timeout_ms = http_config.get('timeoutMs', self.timeout * 1000)
        
        # 1. Resolve all templates
        resolved_url = self._resolve_template(url_template, row_data, template_variables)
        logger.info(f"URL template: '{url_template}' -> Resolved URL: '{resolved_url}'")
        resolved_headers = self._resolve_dict_template(headers_template, row_data, template_variables, remove_empty_fields)
        resolved_query = self._resolve_dict_template(query_template, row_data, template_variables, remove_empty_fields)
        resolved_body = None
        if body_template and method in ('POST', 'PUT', 'PATCH'):
            resolved_body = self._resolve_body_template(body_template, row_data, template_variables, remove_empty_fields)
        
        # 2. Build final URL with query params
        final_url = self._build_url_with_query(resolved_url, resolved_query)
        logger.info(f"Final URL after query params: '{final_url}'")
        
        # 3. SSRF validation
        parsed_url = urlparse(final_url)
        logger.info(f"Parsed URL - scheme: '{parsed_url.scheme}', netloc: '{parsed_url.netloc}', hostname: '{parsed_url.hostname}'")
        validate_url(final_url)  # Raises SSRFError if blocked
        
        # 4. Validate host against connection allowedHosts if connection is used
        if connection_data:
            allowed_hosts = connection_data.get('allowedHosts', [])
            if allowed_hosts and not is_host_allowed(parsed_url.netloc, allowed_hosts):
                raise SSRFError(f"Host '{parsed_url.netloc}' is not in the allowed hosts for this connection")
        
        # 5. Inject authentication from connection
        if connection_data and decrypted_secret:
            resolved_headers, final_url = self._inject_auth(
                connection_data, decrypted_secret, resolved_headers, final_url
            )
        
        # 6. Set default headers
        if 'Content-Type' not in resolved_headers and method in ('POST', 'PUT', 'PATCH'):
            resolved_headers['Content-Type'] = 'application/json'
        if 'Accept' not in resolved_headers:
            resolved_headers['Accept'] = 'application/json'
        
        # 7. Execute HTTP request
        timeout_seconds = timeout_ms / 1000 if timeout_ms else self.timeout
        
        logger.info(f"Executing {method} request to {parsed_url.scheme}://{parsed_url.netloc}{parsed_url.path}")
        
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(timeout_seconds),
                follow_redirects=True,
                max_redirects=self.max_redirects
            ) as client:
                response = await client.request(
                    method=method,
                    url=final_url,
                    headers=resolved_headers,
                    json=resolved_body if resolved_body and isinstance(resolved_body, (dict, list)) else None,
                    content=json.dumps(resolved_body) if resolved_body and not isinstance(resolved_body, (dict, list)) else None
                )
                
                # Check for rate limiting
                if response.status_code == 429:
                    retry_after = response.headers.get('Retry-After')
                    retry_seconds = int(retry_after) if retry_after and retry_after.isdigit() else None
                    raise RateLimitError(
                        provider='http_api',
                        retry_after_seconds=retry_seconds,
                        message=f"Rate limited by target API (HTTP 429)"
                    )
                
                # Check response size
                content_length = response.headers.get('content-length')
                if content_length and int(content_length) > self.max_response_size:
                    raise HttpApiError(f"Response too large: {content_length} bytes (max: {self.max_response_size})")
                
                # Read response body with size limit
                response_body = response.content[:self.max_response_size]
                
                # Log response status
                logger.info(f"HTTP response: {response.status_code} ({len(response_body)} bytes)")
                
                # 8. Extract response data based on config
                return self._extract_response(response, response_body, response_config)
                
        except httpx.TimeoutException as e:
            raise HttpApiError(f"Request timed out after {timeout_seconds}s")
        except httpx.TooManyRedirects as e:
            raise HttpApiError(f"Too many redirects (max: {self.max_redirects})")
        except httpx.RequestError as e:
            raise HttpApiError(f"Request failed: {str(e)}")
    
    def _resolve_template(
        self,
        template: str,
        row_data: Dict[str, Any],
        template_variables: Dict[str, str]
    ) -> str:
        """
        Resolve template placeholders like {{column_name}} or {{Column Name}}
        """
        if not template:
            return template
            
        def _replace(match: re.Match) -> str:
            raw = match.group(1).strip()
            value = _resolve_placeholder_value(raw, row_data, template_variables)
            return _stringify_template_value(value)

        result = _PLACEHOLDER_PATTERN.sub(_replace, template)
        
        # Handle /Column Name syntax (Clay-style references)
        # Skip this if the template looks like a URL (starts with http:// or https://)
        # Also skip if the match is inside {{...}} placeholders
        if not result.startswith(('http://', 'https://')):
            clay_pattern = re.compile(r'/([^/\s,}\]]+(?:\s+[^/\s,}\]]+)*)')
            for match in clay_pattern.finditer(result):
                # Skip if this match is inside {{...}}
                match_pos = match.start()
                # Find the nearest {{ before and }} after this position
                last_open = result.rfind('{{', 0, match_pos)
                next_close = result.find('}}', match_pos)
                if last_open != -1 and next_close != -1:
                    # Check if there's a }} between the {{ and our match
                    close_between = result.find('}}', last_open, match_pos)
                    if close_between == -1:
                        # We're inside {{...}}, skip this match
                        continue
                
                column_ref = match.group(1)
                # Try to find matching column in row_data
                snake_case_key = column_ref.lower().replace(' ', '_')
                value = row_data.get(snake_case_key) or row_data.get(column_ref) or template_variables.get(snake_case_key) or ''
                result = result.replace(match.group(0), _stringify_template_value(value))
        
        return result
    
    def _resolve_dict_template(
        self,
        template_dict: Dict[str, str],
        row_data: Dict[str, Any],
        template_variables: Dict[str, str],
        remove_empty: bool = False
    ) -> Dict[str, str]:
        """
        Resolve templates in a dictionary's values
        """
        result = {}
        for key, value in template_dict.items():
            resolved_value = self._resolve_template(str(value), row_data, template_variables)
            if remove_empty and not resolved_value:
                continue
            result[key] = resolved_value
        return result
    
    def _resolve_body_template(
        self,
        body_template: Any,
        row_data: Dict[str, Any],
        template_variables: Dict[str, str],
        remove_empty: bool = False
    ) -> Any:
        """
        Recursively resolve templates in body (can be dict, list, or string)
        """
        if isinstance(body_template, str):
            return self._resolve_template(body_template, row_data, template_variables)
        elif isinstance(body_template, dict):
            result = {}
            for key, value in body_template.items():
                resolved_value = self._resolve_body_template(value, row_data, template_variables, remove_empty)
                if remove_empty and (resolved_value is None or resolved_value == '' or resolved_value == []):
                    continue
                result[key] = resolved_value
            return result
        elif isinstance(body_template, list):
            return [self._resolve_body_template(item, row_data, template_variables, remove_empty) for item in body_template]
        else:
            return body_template
    
    def _build_url_with_query(self, base_url: str, query_params: Dict[str, str]) -> str:
        """
        Append query parameters to URL
        """
        if not query_params:
            return base_url
            
        parsed = urlparse(base_url)
        existing_query = parse_qs(parsed.query)
        
        # Merge with new params (new params override existing)
        for key, value in query_params.items():
            existing_query[key] = [value]
        
        new_query = urlencode(existing_query, doseq=True)
        return urlunparse((
            parsed.scheme,
            parsed.netloc,
            parsed.path,
            parsed.params,
            new_query,
            parsed.fragment
        ))
    
    def _inject_auth(
        self,
        connection_data: Dict[str, Any],
        secret: str,
        headers: Dict[str, str],
        url: str
    ) -> tuple:
        """
        Inject authentication based on connection auth type
        """
        auth_type = connection_data.get('authType', 'none')
        
        if auth_type == 'bearer':
            headers['Authorization'] = f'Bearer {secret}'
        elif auth_type == 'api_key_header':
            header_name = connection_data.get('authHeaderName', 'X-API-Key')
            headers[header_name] = secret
        elif auth_type == 'api_key_query':
            param_name = connection_data.get('authQueryParamName', 'api_key')
            url = self._build_url_with_query(url, {param_name: secret})
        elif auth_type == 'basic':
            # Assume secret is in format "username:password"
            import base64
            encoded = base64.b64encode(secret.encode()).decode()
            headers['Authorization'] = f'Basic {encoded}'
        
        return headers, url
    
    def _extract_response(
        self,
        response: httpx.Response,
        response_body: bytes,
        response_config: Dict[str, Any]
    ) -> Any:
        """
        Extract data from response based on configuration
        """
        mode = response_config.get('mode', 'raw_json')
        
        if mode == 'status_code':
            return response.status_code
        
        if mode == 'raw_text':
            return response_body.decode('utf-8', errors='replace')
        
        # Try to parse as JSON
        try:
            json_data = json.loads(response_body)
        except json.JSONDecodeError:
            # If not JSON, return as text
            return response_body.decode('utf-8', errors='replace')
        
        if mode == 'raw_json':
            return json_data
        
        if mode == 'json_path':
            path = response_config.get('path', '')
            return self._extract_json_path(json_data, path)
        
        return json_data
    
    def _extract_json_path(self, data: Any, path: str) -> Any:
        """
        Extract value from JSON using dot notation path
        e.g., "data.user.email" -> data["data"]["user"]["email"]
        """
        if not path:
            return data
            
        current = data
        for key in path.split('.'):
            if isinstance(current, dict):
                current = current.get(key)
            elif isinstance(current, list) and key.isdigit():
                index = int(key)
                current = current[index] if 0 <= index < len(current) else None
            else:
                return None
            
            if current is None:
                return None
        
        return current
