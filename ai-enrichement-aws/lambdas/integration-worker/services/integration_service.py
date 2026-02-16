"""
Integration Service for executing integration API requests

Supports provider-specific handlers for different integrations.
"""

import logging
import httpx
from typing import Dict, Any, Optional
import re

from utils.errors import IntegrationError, RateLimitError
from .google_slides_service import GoogleSlidesService

logger = logging.getLogger(__name__)

# Integration registry - mirrors frontend registry
INTEGRATIONS = {
    'prospeo.find_email': {
        'endpoint': 'https://api.prospeo.io/email-finder',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['full_name', 'company'],
    },
    'prospeo.verify_email': {
        'endpoint': 'https://api.prospeo.io/email-verifier',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['email'],
    },
    'prospeo.domain_search': {
        'endpoint': 'https://api.prospeo.io/domain-search',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['domain'],
    },
    'prospeo.linkedin_email': {
        'endpoint': 'https://api.prospeo.io/linkedin-email-finder',
        'method': 'POST',
        'auth_header': 'X-KEY',
        'input_keys': ['linkedin_url'],
    },
    # ZeroBounce integrations
    'zerobounce.validate_email': {
        'endpoint': 'https://api.zerobounce.net/v2/validate',
        'method': 'GET',
        'auth_type': 'query_param',  # API key passed as query param
        'auth_param': 'api_key',
        'input_keys': ['email'],
    },
    # Google Slides integrations
    'google_slides.create_presentation': {
        'provider': 'google_slides',
        'auth_type': 'oauth',
        'dynamic_inputs': True,  # Placeholders extracted at runtime
        'input_keys': ['_template_id', '_folder_id', '_title'],  # Core inputs
    },
}


class IntegrationService:
    """
    Service for executing integration API requests
    """
    
    def __init__(self):
        self.client = httpx.AsyncClient(timeout=30.0)
        self.google_slides_service = GoogleSlidesService()
    
    async def close(self):
        """Close the HTTP client"""
        await self.client.aclose()
    
    def _resolve_input_value(
        self,
        mapping: Dict[str, Any],
        row_data: Dict[str, Any]
    ) -> Optional[str]:
        """
        Resolve an input value from row data using the mapping.
        
        Args:
            mapping: Input mapping with columnKey and optional path
            row_data: Row data dictionary
            
        Returns:
            Resolved value as string, or None if not found
        """
        # Guard against None or non-dict mapping
        if mapping is None or not isinstance(mapping, dict):
            return None
        
        # Guard against None or non-dict row_data
        if row_data is None or not isinstance(row_data, dict):
            return None
        
        column_key = mapping.get('columnKey')
        if not column_key:
            return None
        
        # Get the column value
        value = row_data.get(column_key)
        if value is None:
            return None
        
        # Unwrap { value, sources } wrapper if present
        if isinstance(value, dict) and 'value' in value:
            value = value['value']
        
        # Handle nested path if specified
        path = mapping.get('path')
        if path and value is not None:
            path_parts = path.split('.')
            for part in path_parts:
                if isinstance(value, dict):
                    value = value.get(part)
                elif isinstance(value, list):
                    try:
                        idx = int(part)
                        value = value[idx] if 0 <= idx < len(value) else None
                    except (ValueError, IndexError):
                        value = None
                else:
                    value = None
                
                if value is None:
                    break
                
                # Unwrap nested { value, sources } if present
                if isinstance(value, dict) and 'value' in value:
                    value = value['value']
        
        # Convert to string
        if value is None:
            return None
        
        return str(value)
    
    async def execute_integration(
        self,
        integration_key: str,
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute an integration API request.
        
        Args:
            integration_key: Integration key (e.g., "prospeo.find_email")
            input_mappings: Input mappings from integration config
            row_data: Row data dictionary
            api_key: Decrypted API key for the integration
            
        Returns:
            API response as dictionary
        """
        if input_mappings is None:
            input_mappings = {}
        if row_data is None:
            row_data = {}

        if not isinstance(input_mappings, dict):
            raise IntegrationError('inputMappings must be an object')
        if not isinstance(row_data, dict):
            raise IntegrationError('rowData must be an object')

        # Get integration definition
        integration = INTEGRATIONS.get(integration_key)
        if not integration:
            raise IntegrationError(f"Unknown integration: {integration_key}")
        
        # Resolve input values
        resolved_inputs = {}
        logger.info(f"Resolving {len(integration['input_keys'])} inputs for {integration_key}...")
        
        for input_key in integration['input_keys']:
            mapping = input_mappings.get(input_key)
            if mapping:
                value = self._resolve_input_value(mapping, row_data)
                if value:
                    resolved_inputs[input_key] = value
                    logger.info(f"  ✓ {input_key} -> '{value[:50]}...' (from column {mapping.get('columnKey')})" if len(value) > 50 else f"  ✓ {input_key} -> '{value}' (from column {mapping.get('columnKey')})")
                else:
                    logger.info(f"  ✗ {input_key} -> None (mapping present but value not found)")
            else:
                logger.info(f"  ✗ {input_key} -> None (no mapping)")
        
        logger.info(f"Resolved {len(resolved_inputs)}/{len(integration['input_keys'])} inputs for {integration_key}")
        
        # Execute provider-specific handler
        provider = integration_key.split('.')[0]
        
        if provider == 'prospeo':
            return await self._execute_prospeo(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'zerobounce':
            return await self._execute_zerobounce(
                integration_key=integration_key,
                integration=integration,
                inputs=resolved_inputs,
                api_key=api_key
            )
        elif provider == 'google_slides':
            # Google Slides uses OAuth, not API key
            # connection_id and user_id are passed via input_mappings metadata
            return await self._execute_google_slides(
                integration_key=integration_key,
                integration=integration,
                input_mappings=input_mappings,
                row_data=row_data
            )
        else:
            raise IntegrationError(f"Unknown provider: {provider}")
    
    async def _execute_prospeo(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a Prospeo API request.
        """
        endpoint = integration['endpoint']
        method = integration['method']
        auth_header = integration['auth_header']
        
        headers = {
            'Content-Type': 'application/json',
            auth_header: api_key,
        }
        
        # Build request body based on integration type
        body = {}
        
        if integration_key == 'prospeo.find_email':
            body = {
                'full_name': inputs.get('full_name', ''),
                'company': inputs.get('company', ''),
            }
        elif integration_key == 'prospeo.verify_email':
            body = {
                'email': inputs.get('email', ''),
            }
        elif integration_key == 'prospeo.domain_search':
            body = {
                'company': inputs.get('domain', ''),
            }
        elif integration_key == 'prospeo.linkedin_email':
            body = {
                'url': inputs.get('linkedin_url', ''),
            }
        
        logger.info(f"Prospeo API call: {method} {endpoint}")
        logger.info(f"Request body keys: {list(body.keys())}")
        
        try:
            if method == 'POST':
                response = await self.client.post(
                    endpoint,
                    headers=headers,
                    json=body
                )
            else:
                response = await self.client.get(
                    endpoint,
                    headers=headers,
                    params=body
                )
            
            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by Prospeo. Retry after {retry_after}s")
            
            # Check for errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"Prospeo API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"Prospeo API error: {response.status_code}")
            
            # Parse response
            result = response.json()
            logger.info(f"Prospeo response received, keys: {list(result.keys()) if isinstance(result, dict) else 'non-dict'}")
            
            return result
            
        except httpx.TimeoutException:
            raise IntegrationError("Prospeo API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"Prospeo API request failed: {str(e)}")
    
    async def _execute_zerobounce(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        inputs: Dict[str, str],
        api_key: str
    ) -> Dict[str, Any]:
        """
        Execute a ZeroBounce API request.
        ZeroBounce uses query parameter authentication.
        """
        endpoint = integration['endpoint']
        
        # Build query parameters - ZeroBounce uses api_key as query param
        params = {
            'api_key': api_key,
            'email': inputs.get('email', ''),
        }
        
        logger.info(f"ZeroBounce API call: GET {endpoint}")
        logger.info(f"Request params: email={params.get('email', '')[:30]}...")
        
        try:
            response = await self.client.get(
                endpoint,
                params=params
            )
            
            # Check for rate limiting
            if response.status_code == 429:
                retry_after = response.headers.get('Retry-After', '60')
                raise RateLimitError(f"Rate limited by ZeroBounce. Retry after {retry_after}s")
            
            # Check for errors
            if response.status_code >= 400:
                error_text = response.text[:500]
                logger.error(f"ZeroBounce API error: {response.status_code} - {error_text}")
                raise IntegrationError(f"ZeroBounce API error: {response.status_code}")
            
            # Parse response
            result = response.json()
            
            # Check for API-level errors (ZeroBounce returns 200 with error in body)
            if 'error' in result and result['error']:
                error_msg = result.get('error', 'Unknown error')
                logger.error(f"ZeroBounce API returned error: {error_msg}")
                raise IntegrationError(f"ZeroBounce error: {error_msg}")
            
            logger.info(f"ZeroBounce response received, status: {result.get('status', 'unknown')}")
            
            return result
            
        except httpx.TimeoutException:
            raise IntegrationError("ZeroBounce API request timed out")
        except httpx.RequestError as e:
            raise IntegrationError(f"ZeroBounce API request failed: {str(e)}")
    
    async def _execute_google_slides(
        self,
        integration_key: str,
        integration: Dict[str, Any],
        input_mappings: Dict[str, Dict[str, Any]],
        row_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Execute Google Slides presentation creation.
        
        Google Slides uses OAuth and has special input handling:
        - _template_id: Static value from mapping
        - _folder_id: Static value from mapping
        - _title: Template string that needs resolution
        - Other placeholders: Dynamic mappings to row columns
        """
        logger.info(f"Executing Google Slides integration: {integration_key}")
        
        # Extract connection_id and user_id from task context
        # These should be available from the handler via input_mappings metadata
        connection_id = input_mappings.get('__connection_id__')
        user_id = input_mappings.get('__user_id__')
        
        if not connection_id or not user_id:
            raise IntegrationError("Missing connection_id or user_id for Google Slides integration")
        
        # Extract core inputs
        template_mapping = input_mappings.get('_template_id', {})
        folder_mapping = input_mappings.get('_folder_id', {})
        title_mapping = input_mappings.get('_title', {})
        
        # Get static values
        template_id = template_mapping.get('staticValue')
        folder_id = folder_mapping.get('staticValue')
        title_template = title_mapping.get('template', '')
        
        if not template_id:
            raise IntegrationError("Missing template_id for Google Slides")
        if not title_template:
            raise IntegrationError("Missing title template for Google Slides")
        
        logger.info(f"Template ID: {template_id}")
        logger.info(f"Folder ID: {folder_id}")
        logger.info(f"Title template: {title_template}")
        
        # Resolve title template
        title = self._resolve_template(title_template, row_data)
        logger.info(f"Resolved title: {title}")
        
        # Extract placeholder mappings (all keys except _ prefixed ones and metadata)
        placeholder_values = {}
        for key, mapping in input_mappings.items():
            if key.startswith('_') or key.startswith('__'):
                continue  # Skip core inputs and metadata
            
            if isinstance(mapping, dict):
                # Resolve placeholder value from row data
                value = self._resolve_input_value(mapping, row_data)
                if value:
                    placeholder_values[key] = value
                    logger.info(f"Placeholder {key} -> {value[:50]}..." if len(value) > 50 else f"Placeholder {key} -> {value}")
                else:
                    # Empty string for missing values
                    placeholder_values[key] = ''
                    logger.info(f"Placeholder {key} -> (empty)")
        
        logger.info(f"Resolved {len(placeholder_values)} placeholders")
        
        # Call Google Slides service
        try:
            result = await self.google_slides_service.create_presentation(
                connection_id=connection_id,
                user_id=user_id,
                template_id=template_id,
                title=title,
                folder_id=folder_id,
                placeholder_values=placeholder_values
            )
            
            logger.info(f"✅ Google Slides presentation created: {result.get('presentation_url')}")
            return result
            
        except Exception as e:
            logger.error(f"Failed to create Google Slides presentation: {e}")
            raise IntegrationError(f"Google Slides error: {str(e)}")
    
    def _resolve_template(self, template: str, row_data: Dict[str, Any]) -> str:
        """
        Resolve a template string with {{column}} references
        
        Args:
            template: Template string with {{column}} or {{column.path}} syntax
            row_data: Row data dictionary
            
        Returns:
            Resolved string with placeholders replaced
        """
        if not template:
            return ''
        
        # Find all {{variable}} patterns
        pattern = r'\{\{([^}]+)\}\}'
        
        def replace_match(match):
            column_ref = match.group(1).strip()
            
            # Handle nested paths (e.g., company.name)
            parts = column_ref.split('.')
            value = row_data
            
            for part in parts:
                if isinstance(value, dict):
                    value = value.get(part)
                    # Unwrap {value, sources} wrapper
                    if isinstance(value, dict) and 'value' in value:
                        value = value['value']
                else:
                    return match.group(0)  # Return original if path fails
                
                if value is None:
                    return ''
            
            # Convert to string
            if isinstance(value, (str, int, float, bool)):
                return str(value)
            elif value is None:
                return ''
            else:
                return str(value)  # JSON stringify for complex objects
        
        return re.sub(pattern, replace_match, template)
