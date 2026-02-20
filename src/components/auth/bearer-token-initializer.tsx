'use client';

import { useEffect } from 'react';
import { useSession } from '@/lib/auth-client';
import { fetchAndStoreBearerToken } from '@/lib/fetch-bearer-token';

/**
 * Ensures a bearer token is available in localStorage after the user is authenticated.
 *
 * Compares the current session user ID against the stored user ID to detect
 * account switches. When the user changes (or on first login), the old bearer
 * token is cleared and a fresh one is fetched.
 */
export function BearerTokenInitializer() {
  const { data: session } = useSession();

  useEffect(() => {
    if (!session?.user?.id) return;

    const storedUserId = localStorage.getItem('bearer_token_user_id');

    // If user changed or no token exists, fetch a fresh token
    if (storedUserId !== session.user.id || !localStorage.getItem('bearer_token')) {
      localStorage.removeItem('bearer_token');
      fetchAndStoreBearerToken().then((success) => {
        if (success) {
          localStorage.setItem('bearer_token_user_id', session.user.id);
        }
      });
    }
  }, [session?.user?.id]);

  return null;
}
