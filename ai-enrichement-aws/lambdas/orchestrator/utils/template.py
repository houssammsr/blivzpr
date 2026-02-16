"""
Template variable resolution utilities
Adapted from existing FastAPI resolve_prompt_template function
"""

import json
import logging
import re
from typing import Dict, Any, Tuple, List, Optional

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


def _resolve_placeholder_value(
    placeholder: str,
    row_data: Dict[str, Any],
    source_columns: Optional[Dict[str, str]],
) -> Any:
    raw = (placeholder or '').strip()
    if not raw:
        return ''

    if '.' in raw:
        base, rest = raw.split('.', 1)
        base = base.strip()
        path = [p.strip() for p in rest.split('.') if p.strip() != '']
    else:
        base, path = raw.strip(), []

    source_columns = source_columns or {}

    column_key = source_columns.get(raw) or source_columns.get(base)
    base_value = None

    if column_key:
        base_value = row_data.get(column_key)
    else:
        for candidate in _candidate_base_keys(base):
            if candidate in row_data:
                base_value = row_data.get(candidate)
                break

    if not path:
        return base_value
    return _get_value_at_path(base_value, path)


def resolve_prompt_template(
    template: str,
    row_data: Dict[str, Any],
    source_columns: Optional[Dict[str, str]] = None
) -> Tuple[str, Dict[str, str]]:
    """
    Resolve template variables in prompt with actual row data.
    Adapted from existing FastAPI implementation.
    
    Args:
        template: Prompt template with {{variables}}
        row_data: Row data containing all column values
        source_columns: Mapping of template variables to column keys
    
    Returns:
        Tuple of (resolved_prompt, template_variables_dict)
        
    Example:
        template = "Research {{company}} at {{website}}"
        row_data = {"company": "Acme Corp", "website": "acme.com", "industry": "Tech"}
        source_columns = {"company": "company", "website": "website"}
        
        Returns: ("Research Acme Corp at acme.com", {"company": "Acme Corp", "website": "acme.com"})
    """
    
    resolved_prompt = template
    template_variables: Dict[str, str] = {}

    if not template:
        return resolved_prompt, template_variables

    def _replace(match: re.Match) -> str:
        raw = match.group(1).strip()
        value = _resolve_placeholder_value(raw, row_data, source_columns)
        rendered = _stringify_template_value(value)
        template_variables[raw] = rendered
        return rendered

    resolved_prompt = _PLACEHOLDER_PATTERN.sub(_replace, template)

    if source_columns:
        for template_var in source_columns.keys():
            raw = (template_var or '').strip()
            if not raw:
                continue
            if raw in template_variables:
                continue
            value = _resolve_placeholder_value(raw, row_data, source_columns)
            template_variables[raw] = _stringify_template_value(value)

    logger.info(f"Template resolved: {len(template_variables)} variables substituted")
    logger.debug(f"Template variables: {template_variables}")

    return resolved_prompt, template_variables


def validate_template_variables(
    template: str,
    source_columns: Optional[Dict[str, str]],
    row_data: Dict[str, Any]
) -> bool:
    """
    Validate that template variables can be resolved with provided data
    
    Args:
        template: Prompt template with {{variables}}
        source_columns: Mapping of template variables to column keys
        row_data: Row data containing column values
        
    Returns:
        True if all template variables can be resolved
    """
    
    source_columns = source_columns or {}
    missing_columns: List[str] = []
    empty_values: List[str] = []

    if source_columns:
        for template_var, column_key in source_columns.items():
            if column_key not in row_data:
                missing_columns.append(column_key)
                continue
            column_value = row_data.get(column_key, "")
            if column_value is None or str(column_value).strip() == "":
                base = (template_var or '').split('.', 1)[0].strip()
                empty_values.append(base or column_key)
    else:
        variables = extract_template_variables(template)
        if not variables:
            return True

        for var in variables:
            base = var.split('.', 1)[0].strip()

            found_key = None
            for candidate in _candidate_base_keys(base):
                if candidate in row_data:
                    found_key = candidate
                    break
            if not found_key:
                missing_columns.append(base)
                continue
            column_value = row_data.get(found_key, "")
            if column_value is None or str(column_value).strip() == "":
                empty_values.append(base)

    if missing_columns:
        logger.warning(f"Missing columns in row data: {missing_columns}")

    if empty_values:
        logger.debug(f"Empty values for columns: {empty_values}")

    return len(missing_columns) == 0


def extract_template_variables(template: str) -> List[str]:
    """
    Extract template variable names from a template string
    
    Args:
        template: Template string with {{variables}}
        
    Returns:
        List of variable names found in template
        
    Example:
        "Research {{company}} at {{website}}" -> ["company", "website"]
    """
    
    import re
    
    # Pattern to match {{variable}} and {{ variable }}
    pattern = r'\{\{\s*([^}]+)\s*\}\}'
    matches = re.findall(pattern, template)
    
    # Clean up variable names (strip whitespace)
    variables = [var.strip() for var in matches]
    
    logger.debug(f"Extracted template variables: {variables}")
    return variables
