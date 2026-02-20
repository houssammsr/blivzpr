/**
 * Manual bearer token fetch utility
 * Use this if the automatic token storage isn't working
 */

export async function fetchAndStoreBearerToken(): Promise<boolean> {
  try {
    console.log('[Bearer Token] Fetching from /api/auth/get-session...');
    
    // Try the get-session endpoint which should return the bearer token
    const response = await fetch('/api/auth/get-session', {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    console.log('[Bearer Token] Response status:', response.status);
    console.log('[Bearer Token] Response headers:', [...response.headers.entries()]);

    // Check for bearer token in response headers
    const bearerToken = response.headers.get('set-auth-token') || 
                       response.headers.get('authorization')?.replace('Bearer ', '');

    if (bearerToken) {
      localStorage.setItem('bearer_token', bearerToken);
      console.log('[Bearer Token] ✅ Token stored successfully');
      console.log('[Bearer Token] Token preview:', bearerToken.substring(0, 20) + '...');
      return true;
    }

    // If not in headers, check response body
    const data = await response.json();
    console.log('[Bearer Token] Response data:', data);

    const bodyToken =
      (data as any)?.token ||
      (data as any)?.session?.token;

    if (bodyToken) {
      localStorage.setItem('bearer_token', bodyToken);
      console.log('[Bearer Token] ✅ Token stored from response body');
      return true;
    }

    console.warn('[Bearer Token] ⚠️ No bearer token found in response');
    return false;
  } catch (error) {
    console.error('[Bearer Token] ❌ Failed to fetch token:', error);
    return false;
  }
}

/**
 * Check if bearer token exists and is valid
 */
export function hasBearerToken(): boolean {
  if (typeof window === 'undefined') return false;
  const token = localStorage.getItem('bearer_token');
  return !!token && token.length > 0;
}

/**
 * Clear bearer token from storage
 */
export function clearBearerToken(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('bearer_token');
  localStorage.removeItem('bearer_token_user_id');
  console.log('[Bearer Token] Token cleared from storage');
}
