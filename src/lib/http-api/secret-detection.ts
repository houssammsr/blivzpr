/**
 * Utility to detect potential API keys, tokens, or secrets in HTTP headers and query parameters.
 * Used to warn users to use connections instead of hardcoding secrets.
 */

// Suspicious header names that typically contain secrets
const SENSITIVE_HEADER_NAMES = [
  'authorization',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'auth-token',
  'x-access-token',
  'access-token',
  'bearer',
  'token',
  'secret',
  'password',
  'api_key',
  'private-key',
  'client-secret',
];

// Suspicious query parameter names
const SENSITIVE_PARAM_NAMES = [
  'api_key',
  'apikey',
  'key',
  'token',
  'access_token',
  'auth',
  'secret',
  'password',
  'api-key',
  'auth_token',
  'private_key',
  'client_secret',
];

// Patterns that look like API keys/tokens in values
const SECRET_VALUE_PATTERNS = [
  /^sk-[a-zA-Z0-9]{20,}$/i,           // Stripe-style secret keys
  /^pk-[a-zA-Z0-9]{20,}$/i,           // Stripe-style public keys
  /^[a-zA-Z0-9]{32,}$/,               // Long alphanumeric strings (32+ chars)
  /^Bearer\s+[a-zA-Z0-9._-]+$/i,      // Bearer tokens
  /^[a-zA-Z0-9._-]{40,}$/,            // JWT-like tokens
  /^[A-Z0-9]{20,}$/,                  // All-caps tokens (common in some APIs)
];

export type SecretDetectionResult = {
  found: boolean;
  location?: 'header' | 'query';
  fieldName?: string;
  reason?: string;
};

/**
 * Check if a header name is typically used for secrets
 */
function isSensitiveHeaderName(name: string): boolean {
  const normalized = name.toLowerCase().trim();
  return SENSITIVE_HEADER_NAMES.some(sensitive => 
    normalized === sensitive || normalized.includes(sensitive)
  );
}

/**
 * Check if a query parameter name is typically used for secrets
 */
function isSensitiveParamName(name: string): boolean {
  const normalized = name.toLowerCase().trim();
  return SENSITIVE_PARAM_NAMES.some(sensitive => 
    normalized === sensitive || normalized.includes(sensitive)
  );
}

/**
 * Check if a value looks like an API key or token
 */
function looksLikeSecret(value: string): boolean {
  if (!value || value.trim().length < 20) {
    return false; // Too short to be a real secret
  }

  const trimmed = value.trim();
  
  // Check against known patterns
  return SECRET_VALUE_PATTERNS.some(pattern => pattern.test(trimmed));
}

/**
 * Check if a value contains template variables ({{...}})
 * If it does, it's likely a dynamic value, not a hardcoded secret
 */
function hasTemplateVariables(value: string): boolean {
  return /\{\{[^}]+\}\}/.test(value);
}

/**
 * Detect potential secrets in headers
 */
export function detectSecretInHeaders(headers: Array<{ key: string; value: string }>): SecretDetectionResult {
  for (const header of headers) {
    if (!header.key.trim() || !header.value.trim()) {
      continue; // Skip empty headers
    }

    // Skip if value is templated (dynamic)
    if (hasTemplateVariables(header.value)) {
      continue;
    }

    // Check if header name is sensitive
    if (isSensitiveHeaderName(header.key)) {
      return {
        found: true,
        location: 'header',
        fieldName: header.key,
        reason: `Header "${header.key}" typically contains authentication credentials`,
      };
    }

    // Check if value looks like a secret
    if (looksLikeSecret(header.value)) {
      return {
        found: true,
        location: 'header',
        fieldName: header.key,
        reason: `Header "${header.key}" appears to contain an API key or token`,
      };
    }
  }

  return { found: false };
}

/**
 * Detect potential secrets in query parameters
 */
export function detectSecretInQueryParams(queryParams: Array<{ key: string; value: string }>): SecretDetectionResult {
  for (const param of queryParams) {
    if (!param.key.trim() || !param.value.trim()) {
      continue; // Skip empty params
    }

    // Skip if value is templated (dynamic)
    if (hasTemplateVariables(param.value)) {
      continue;
    }

    // Check if param name is sensitive
    if (isSensitiveParamName(param.key)) {
      return {
        found: true,
        location: 'query',
        fieldName: param.key,
        reason: `Query parameter "${param.key}" typically contains authentication credentials`,
      };
    }

    // Check if value looks like a secret
    if (looksLikeSecret(param.value)) {
      return {
        found: true,
        location: 'query',
        fieldName: param.key,
        reason: `Query parameter "${param.key}" appears to contain an API key or token`,
      };
    }
  }

  return { found: false };
}

/**
 * Detect potential secrets in both headers and query parameters
 */
export function detectSecretsInRequest(
  headers: Array<{ key: string; value: string }>,
  queryParams: Array<{ key: string; value: string }>
): SecretDetectionResult {
  // Check headers first
  const headerResult = detectSecretInHeaders(headers);
  if (headerResult.found) {
    return headerResult;
  }

  // Check query params
  const paramResult = detectSecretInQueryParams(queryParams);
  if (paramResult.found) {
    return paramResult;
  }

  return { found: false };
}
