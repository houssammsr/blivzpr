import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { cache } from 'react';
import 'server-only';

/**
 * Requires an authenticated user for data access layer functions
 * This function can be used in DAL functions to ensure a user is authenticated
 * It returns the user data from the session or redirects to login if no session exists
 *
 * @returns The user object from the authenticated session
 */
export const requireUser = cache(async () => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  return session.user;
});
