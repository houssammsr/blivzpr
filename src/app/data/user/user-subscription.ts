import { cache } from 'react';
import 'server-only';
import { requireUser } from './require-user';
import { listsDb } from '@/db/lists-drizzle';
import { eq, and } from 'drizzle-orm';
import { subscriptions, plans } from '@/db/lists-schema';

/**
 * Get the current user's plan name
 * Queries active subscription or returns 'Free'
 */
export const getUserPlan = cache(async () => {
  const user = await requireUser();

  try {
    const [activeSubscription] = await listsDb
      .select({ planName: plans.name })
      .from(subscriptions)
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(
        and(
          eq(subscriptions.userId, user.id),
          eq(subscriptions.status, 'active')
        )
      )
      .limit(1);

    return activeSubscription?.planName ?? 'Free';
  } catch (error) {
    console.error('Failed to fetch user plan:', error);
    return 'Free';
  }
});
