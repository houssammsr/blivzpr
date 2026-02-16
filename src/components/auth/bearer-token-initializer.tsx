'use client';

import { useEffect } from 'react';
import { hasBearerToken, fetchAndStoreBearerToken } from '@/lib/fetch-bearer-token';

/**
 * Ensures a bearer token is available in localStorage after the user is authenticated.
 *
 * This is used in the authenticated dashboard layout so that features
 * like AWS enrichment can rely on `localStorage['bearer_token']` being present
 * without each caller needing to fetch it.
 */
export function BearerTokenInitializer() {
  useEffect(() => {
    // Only attempt to fetch if we don't already have a token
    if (!hasBearerToken()) {
      fetchAndStoreBearerToken();
    }
  }, []);

  return null;
}
