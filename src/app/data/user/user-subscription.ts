import { cache } from 'react';
import 'server-only';
import { requireUser } from './require-user';

/**
 * Get the current user's plan name
 * With no subscription system, all authenticated users are on the Pro plan
 */
export const getUserPlan = cache(async () => {
  await requireUser();
  return 'Pro';
});
