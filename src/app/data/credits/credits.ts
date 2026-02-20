import { cache } from 'react';
import 'server-only';
import { listsDb } from '@/db/lists-drizzle';
import { eq, desc } from 'drizzle-orm';
import { credit_transactions, user_credits } from '@/db/lists-schema';
import { requireUser } from '@/app/data/user/require-user';

/**
 * Get the credit balance for a user (including trial credits)
 */
export const getUserCreditBalance = cache(async () => {
  const user = await requireUser();

  try {
    const [userCredit] = await listsDb
      .select()
      .from(user_credits)
      .where(eq(user_credits.userId, user.id));

    const purchasedBalance = Number(userCredit?.balance || 0);
    const trialBalance = Number(userCredit?.trialBalance || 0);
    const trialExpiresAt = userCredit?.trialExpiresAt || null;

    const now = new Date();
    const validTrialBalance = trialExpiresAt && trialExpiresAt > now ? trialBalance : 0;
    const totalBalance = purchasedBalance + validTrialBalance;

    return {
      purchasedBalance,
      trialBalance: validTrialBalance,
      trialExpiresAt: validTrialBalance > 0 ? trialExpiresAt : null,
      totalBalance,
    };
  } catch (error) {
    console.error('Failed to fetch credit balance:', error);
    return {
      purchasedBalance: 0,
      trialBalance: 0,
      trialExpiresAt: null,
      totalBalance: 0,
    };
  }
});

/**
 * Get credit transaction history for the current user
 */
export const getUserCreditTransactions = cache(async () => {
  const user = await requireUser();

  try {
    return await listsDb
      .select()
      .from(credit_transactions)
      .where(eq(credit_transactions.userId, user.id))
      .orderBy(desc(credit_transactions.createdAt));
  } catch (error) {
    console.error('Failed to fetch credit transactions:', error);
    return [];
  }
});
