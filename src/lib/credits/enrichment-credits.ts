'use server';

import { listsDb } from '@/db/lists-drizzle';
import { eq } from 'drizzle-orm';
import { user_credits, credit_transactions } from '@/db/lists-schema';
import { requireUser } from '@/app/data/user/require-user';
import { getCreditCost, calculateJobCreditCost, calculateAffordableRows } from './credit-costs';

export type CreditCheckResult = {
  canAfford: boolean;
  required: number;
  available: number;
  affordableRows: number;
  totalRows: number;
  costPerTask: number;
};

/**
 * Check if user can afford an enrichment job
 */
export async function checkEnrichmentCredits(
  taskType: string,
  rowCount: number
): Promise<CreditCheckResult> {
  const user = await requireUser();

  const costPerTask = getCreditCost(taskType);
  const required = calculateJobCreditCost(taskType, rowCount);

  const [userCredit] = await listsDb
    .select()
    .from(user_credits)
    .where(eq(user_credits.userId, user.id));

  const purchasedBalance = Number(userCredit?.balance || 0);
  const trialBalance = Number(userCredit?.trialBalance || 0);
  const trialExpiresAt = userCredit?.trialExpiresAt;

  const now = new Date();
  const validTrialBalance = trialExpiresAt && trialExpiresAt > now ? trialBalance : 0;
  const available = purchasedBalance + validTrialBalance;

  const affordableRows = calculateAffordableRows(taskType, available);
  const canAfford = available >= required;

  return {
    canAfford,
    required,
    available,
    affordableRows: Math.min(affordableRows, rowCount),
    totalRows: rowCount,
    costPerTask,
  };
}

export type ReserveCreditsResult = {
  success: boolean;
  reservationId?: string;
  deducted?: number;
  newBalance?: number;
  error?: string;
};

/**
 * Reserve (deduct) credits before submitting an enrichment job
 */
export async function reserveEnrichmentCredits(
  taskType: string,
  rowCount: number,
  jobId: string,
  listId: string,
  columnKey: string
): Promise<ReserveCreditsResult> {
  const user = await requireUser();

  const costPerTask = getCreditCost(taskType);
  const totalCost = calculateJobCreditCost(taskType, rowCount);

  if (totalCost === 0) {
    return {
      success: true,
      reservationId: `free_${jobId}`,
      deducted: 0,
      newBalance: 0,
    };
  }

  try {
    const [userCredit] = await listsDb
      .select()
      .from(user_credits)
      .where(eq(user_credits.userId, user.id));

    if (!userCredit) {
      return {
        success: false,
        error: 'No credit record found. Please purchase credits first.',
      };
    }

    const purchasedBalance = Number(userCredit.balance);
    const trialBalance = Number(userCredit.trialBalance || 0);
    const trialExpiresAt = userCredit.trialExpiresAt;

    const now = new Date();
    const validTrialBalance = trialExpiresAt && trialExpiresAt > now ? trialBalance : 0;
    const totalAvailable = purchasedBalance + validTrialBalance;

    if (totalAvailable < totalCost) {
      return {
        success: false,
        error: `Insufficient credits. Need ${totalCost}, have ${totalAvailable}.`,
      };
    }

    // Deduct from trial credits first, then from purchased
    let remainingToDeduct = totalCost;
    let newTrialBalance = validTrialBalance;
    let newPurchasedBalance = purchasedBalance;
    let trialUsed = 0;
    let purchasedUsed = 0;

    if (validTrialBalance > 0 && remainingToDeduct > 0) {
      const trialDeduction = Math.min(validTrialBalance, remainingToDeduct);
      newTrialBalance = validTrialBalance - trialDeduction;
      remainingToDeduct -= trialDeduction;
      trialUsed = trialDeduction;
    }

    if (remainingToDeduct > 0) {
      newPurchasedBalance = purchasedBalance - remainingToDeduct;
      purchasedUsed = remainingToDeduct;
    }

    const reservationId = `res_${jobId}_${Date.now()}`;

    // Record transaction (serves as idempotency key)
    await listsDb.insert(credit_transactions).values({
      userId: user.id,
      type: 'spend',
      amount: String(-totalCost),
      meta: {
        reservationId,
        jobId,
        listId,
        columnKey,
        taskType,
        rowCount,
        costPerTask,
        trialCreditsUsed: trialUsed,
        purchasedCreditsUsed: purchasedUsed,
        status: 'reserved',
      },
    });

    // Update user balance
    await listsDb
      .update(user_credits)
      .set({
        balance: String(newPurchasedBalance),
        trialBalance: String(newTrialBalance),
        updatedAt: new Date(),
      })
      .where(eq(user_credits.userId, user.id));

    const newBalance = newPurchasedBalance + newTrialBalance;

    return {
      success: true,
      reservationId,
      deducted: totalCost,
      newBalance,
    };
  } catch (error) {
    console.error('Error reserving credits:', error);
    return {
      success: false,
      error: 'Failed to reserve credits. Please try again.',
    };
  }
}

export type RefundCreditsResult = {
  success: boolean;
  refunded?: number;
  newBalance?: number;
  error?: string;
};

/**
 * Refund credits for failed tasks after job completion
 */
export async function refundFailedTaskCredits(
  userId: string,
  jobId: string,
  taskType: string,
  failedCount: number,
  reservationId?: string
): Promise<RefundCreditsResult> {
  if (failedCount <= 0) {
    return { success: true, refunded: 0 };
  }

  const costPerTask = getCreditCost(taskType);
  const refundAmount = costPerTask * failedCount;

  if (refundAmount === 0) {
    return { success: true, refunded: 0 };
  }

  try {
    const [userCredit] = await listsDb
      .select()
      .from(user_credits)
      .where(eq(user_credits.userId, userId));

    if (!userCredit) {
      return { success: false, error: 'User credit record not found' };
    }

    const currentBalance = Number(userCredit.balance);
    const newBalance = currentBalance + refundAmount;

    // Record refund transaction
    await listsDb.insert(credit_transactions).values({
      userId,
      type: 'refund',
      amount: String(refundAmount),
      meta: {
        jobId,
        reservationId,
        taskType,
        failedCount,
        costPerTask,
        reason: 'failed_tasks',
      },
    });

    // Update balance
    await listsDb
      .update(user_credits)
      .set({
        balance: String(newBalance),
        updatedAt: new Date(),
      })
      .where(eq(user_credits.userId, userId));

    return { success: true, refunded: refundAmount, newBalance };
  } catch (error) {
    console.error('Error refunding credits:', error);
    return { success: false, error: 'Failed to refund credits' };
  }
}

/**
 * Server action to refund failed tasks - can be called from client
 */
export async function refundJobFailedTasks(
  jobId: string,
  taskType: string,
  failedCount: number,
  reservationId?: string
): Promise<RefundCreditsResult> {
  const user = await requireUser();
  return refundFailedTaskCredits(user.id, jobId, taskType, failedCount, reservationId);
}
