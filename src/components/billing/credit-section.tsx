import { headers } from 'next/headers';
import { UserCredits } from './user-credits';
import { auth } from '@/lib/auth';
import { listsDb } from '@/db/lists-drizzle';
import { eq, isNotNull, and } from 'drizzle-orm';
import { plans, subscriptions } from '@/db/lists-schema';
import { getUserCreditBalance } from '@/app/data/credits';

export async function CreditSection() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return null;
  }

  // Get user credits using cached function
  const { purchasedBalance, trialBalance, trialExpiresAt, totalBalance } = await getUserCreditBalance();

  // Get credit packs from plans table
  const creditPacksRaw = await listsDb
    .select({
      id: plans.id,
      name: plans.name,
      price: plans.price,
      variantId: plans.variantId,
      creditAmount: plans.creditAmount,
    })
    .from(plans)
    .where(isNotNull(plans.creditAmount));

  const creditPacks = creditPacksRaw.filter(
    (pack): pack is typeof pack & { creditAmount: number } => pack.creditAmount !== null,
  );

  // Get active subscription with monthly credits info
  const [activeSubscription] = await listsDb
    .select({
      planName: plans.name,
      monthlyCredits: plans.monthlyCredits,
      renewsAt: subscriptions.renewsAt,
      interval: plans.interval,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(subscriptions.planId, plans.id))
    .where(
      and(
        eq(subscriptions.userId, session.user.id),
        eq(subscriptions.status, 'active')
      )
    )
    .limit(1);

  const subscriptionInfo = activeSubscription?.monthlyCredits
    ? {
        planName: activeSubscription.planName,
        monthlyCredits: activeSubscription.monthlyCredits,
        renewsAt: activeSubscription.renewsAt,
        interval: activeSubscription.interval || 'month',
      }
    : null;

  const trialCreditsInfo = trialBalance > 0 && trialExpiresAt
    ? {
        balance: trialBalance,
        expiresAt: trialExpiresAt,
      }
    : null;

  const hasActiveSubscription = !!activeSubscription;

  return (
    <UserCredits
      userId={session.user.id}
      balance={totalBalance}
      purchasedBalance={purchasedBalance}
      creditPacks={creditPacks}
      subscriptionInfo={subscriptionInfo}
      trialCreditsInfo={trialCreditsInfo}
      hasActiveSubscription={hasActiveSubscription}
    />
  );
}
