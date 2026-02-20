'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { eq, sql, and, notInArray, isNotNull } from 'drizzle-orm';
import {
  listProducts,
  createCheckout,
  cancelSubscription as cancelLemonSqueezySubscription,
  updateSubscription,
  listPrices,
  getProduct,
  type Variant,
} from '@lemonsqueezy/lemonsqueezy.js';
import { listsDb } from '@/db/lists-drizzle';
import {
  plans,
  subscriptions,
  user_credits,
  credit_transactions,
  credit_grants,
  type Plan,
  type NewPlan,
  type Subscription,
} from '@/db/lists-schema';
import { auth } from '@/lib/auth';
import { configureLemonSqueezy } from '@/config/lemonsqueezy';
import { isSubscriptionWebhook } from '@/lib/lemonsqueezy/typeguards';
import {
  type SubscriptionStatusType,
  type LemonSqueezyVariant,
  type OrderWebhookData,
} from '@/types/lemonsqueezy';

/**
 * Syncs products and variants from Lemon Squeezy to our database
 */
export async function syncPlans(): Promise<Plan[]> {
  configureLemonSqueezy();

  const products = await listProducts({
    filter: { storeId: process.env.LEMONSQUEEZY_STORE_ID },
    include: ['variants'],
  });

  const allVariants = products.data?.included as LemonSqueezyVariant[] | undefined;

  if (!allVariants || allVariants.length === 0) {
    return await listsDb.select().from(plans);
  }

  const currentVariantIds: number[] = [];

  for (const v of allVariants) {
    const variant = v.attributes;

    if (variant.status === 'draft' || (allVariants.length !== 1 && variant.status === 'pending')) {
      continue;
    }

    const productName = (await getProduct(variant.product_id)).data?.data.attributes.name ?? '';

    const variantPriceObject = await listPrices({
      filter: { variantId: v.id },
    });

    const currentPriceObj = variantPriceObject.data?.data[0];

    const isSubscription =
      currentPriceObj && currentPriceObj.attributes.category === 'subscription';

    // Extract credit amount from variant name for one-time credit packs
    let creditAmount = 0;
    if (!isSubscription && variant.name) {
      const match = variant.name.match(/(\d+)\s*Credits?/i);
      if (match && match[1]) {
        creditAmount = parseInt(match[1], 10);
      }
    }

    // Extract monthly credits from variant name/description for subscriptions
    let monthlyCredits = 0;
    if (isSubscription) {
      const textToSearch = `${variant.name || ''} ${variant.description || ''}`;
      const monthlyMatch = textToSearch.match(/(\d+)k?\s*monthly\s*credits/i);
      const perMonthMatch = textToSearch.match(/(\d+)k?\s*credits?\s*\/\s*mo/i);

      if (monthlyMatch && monthlyMatch[1]) {
        monthlyCredits = parseInt(monthlyMatch[1], 10);
        if (textToSearch.toLowerCase().includes(`${monthlyMatch[1]}k`)) {
          monthlyCredits *= 1000;
        }
      } else if (perMonthMatch && perMonthMatch[1]) {
        monthlyCredits = parseInt(perMonthMatch[1], 10);
        if (textToSearch.toLowerCase().includes(`${perMonthMatch[1]}k`)) {
          monthlyCredits *= 1000;
        }
      }
    }

    if (!isSubscription && creditAmount === 0) {
      continue;
    }

    currentVariantIds.push(parseInt(v.id));

    const isUsageBased = isSubscription && currentPriceObj?.attributes.usage_aggregation !== null;
    const interval = isSubscription ? currentPriceObj?.attributes.renewal_interval_unit : null;
    const intervalCount = isSubscription
      ? currentPriceObj?.attributes.renewal_interval_quantity
      : null;
    const trialInterval = isSubscription ? currentPriceObj?.attributes.trial_interval_unit : null;
    const trialIntervalCount = isSubscription
      ? currentPriceObj?.attributes.trial_interval_quantity
      : null;

    const price = currentPriceObj
      ? isUsageBased
        ? currentPriceObj.attributes.unit_price_decimal
        : currentPriceObj.attributes.unit_price
      : '0';

    const priceString = price !== null ? price.toString() : '';

    const planData: NewPlan = {
      name: variant.name,
      description: variant.description,
      price: priceString,
      interval,
      intervalCount,
      isUsageBased: isUsageBased || false,
      productId: variant.product_id,
      productName,
      variantId: parseInt(v.id),
      trialInterval,
      trialIntervalCount,
      creditAmount: creditAmount > 0 ? creditAmount : null,
      monthlyCredits: monthlyCredits > 0 ? monthlyCredits : null,
    };

    await listsDb.insert(plans).values(planData).onConflictDoUpdate({
      target: plans.variantId,
      set: planData,
    });
  }

  // Remove stale plans
  if (currentVariantIds.length > 0) {
    await listsDb
      .delete(plans)
      .where(notInArray(plans.variantId, currentVariantIds));
  }

  return await listsDb.select().from(plans);
}

/**
 * Creates a checkout URL for a specific plan variant
 */
export async function getCheckoutURL(variantId: number, embed = false) {
  configureLemonSqueezy();

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const checkout = await createCheckout(process.env.LEMONSQUEEZY_STORE_ID!, variantId, {
    checkoutOptions: {
      embed,
      media: false,
      logo: !embed,
    },
    checkoutData: {
      email: session.user.email ?? undefined,
      custom: {
        user_id: session.user.id,
      },
    },
    productOptions: {
      enabledVariants: [variantId],
      redirectUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/billing/`,
      receiptButtonText: 'Go to Dashboard',
      receiptThankYouNote: 'Thank you for subscribing!',
    },
  });

  return checkout.data?.data.attributes.url;
}

/**
 * Creates a checkout URL for buying credits
 */
export async function getCreditCheckoutURL(variantId: number, embed = false) {
  configureLemonSqueezy();

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const [plan] = await listsDb.select().from(plans).where(eq(plans.variantId, variantId));

  if (!plan || plan.creditAmount === null || plan.creditAmount <= 0) {
    throw new Error('Invalid credit pack variant');
  }

  const checkout = await createCheckout(process.env.LEMONSQUEEZY_STORE_ID!, variantId, {
    checkoutOptions: {
      embed,
      media: false,
      logo: !embed,
    },
    checkoutData: {
      email: session.user.email ?? undefined,
      custom: {
        user_id: session.user.id,
      },
    },
    productOptions: {
      enabledVariants: [variantId],
      redirectUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/billing/`,
      receiptButtonText: 'Go to Dashboard',
      receiptThankYouNote: 'Thank you for your purchase!',
    },
  });

  return checkout.data?.data.attributes.url;
}

/**
 * Gets all subscriptions for the current user
 */
export async function getUserSubscriptions(): Promise<
  Array<{
    subscription: Subscription;
    plan: {
      id: number;
      name: string;
      price: string;
      interval: string | null;
      intervalCount: number | null;
      isUsageBased: boolean | null;
    };
  }>
> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  return await listsDb
    .select({
      subscription: subscriptions,
      plan: {
        id: plans.id,
        name: plans.name,
        price: plans.price,
        interval: plans.interval,
        intervalCount: plans.intervalCount,
        isUsageBased: plans.isUsageBased,
      },
    })
    .from(subscriptions)
    .innerJoin(plans, eq(subscriptions.planId, plans.id))
    .where(eq(subscriptions.userId, session.user.id));
}

type SubscriptionActionResponse = {
  success: boolean;
  message: string;
};

/**
 * Cancels a user's subscription
 */
export async function cancelSubscription(
  subscriptionId: string,
): Promise<SubscriptionActionResponse> {
  configureLemonSqueezy();

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const [subscription] = await listsDb
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.lemonSqueezyId, subscriptionId))
    .limit(1);

  if (!subscription) {
    throw new Error('Subscription not found');
  }

  if (subscription.userId !== session.user.id) {
    throw new Error('Unauthorized');
  }

  try {
    await cancelLemonSqueezySubscription(subscriptionId);

    await listsDb
      .update(subscriptions)
      .set({
        status: 'cancelled' as SubscriptionStatusType,
        statusFormatted: 'Cancelled',
      })
      .where(eq(subscriptions.lemonSqueezyId, subscriptionId));

    revalidatePath('/billing');

    return { success: true, message: 'Subscription cancelled successfully' };
  } catch (error: any) {
    console.error('Error cancelling subscription:', error);
    return { success: false, message: error.message || 'Failed to cancel subscription' };
  }
}

/**
 * Pauses a user's subscription
 */
export async function pauseSubscription(
  subscriptionId: string,
): Promise<SubscriptionActionResponse> {
  configureLemonSqueezy();

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const [subscription] = await listsDb
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.lemonSqueezyId, subscriptionId))
    .limit(1);

  if (!subscription) {
    throw new Error('Subscription not found');
  }

  if (subscription.userId !== session.user.id) {
    throw new Error('Unauthorized');
  }

  try {
    await updateSubscription(subscriptionId, { pause: { mode: 'void' } });

    await listsDb
      .update(subscriptions)
      .set({ isPaused: true })
      .where(eq(subscriptions.lemonSqueezyId, subscriptionId));

    revalidatePath('/billing');

    return { success: true, message: 'Subscription paused successfully' };
  } catch (error: any) {
    console.error('Error pausing subscription:', error);
    return { success: false, message: error.message || 'Failed to pause subscription' };
  }
}

/**
 * Resumes a paused subscription
 */
export async function resumeSubscription(
  subscriptionId: string,
): Promise<SubscriptionActionResponse> {
  configureLemonSqueezy();

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const [subscription] = await listsDb
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.lemonSqueezyId, subscriptionId))
    .limit(1);

  if (!subscription) {
    throw new Error('Subscription not found');
  }

  if (subscription.userId !== session.user.id) {
    throw new Error('Unauthorized');
  }

  try {
    await updateSubscription(subscriptionId, { pause: null });

    await listsDb
      .update(subscriptions)
      .set({ isPaused: false })
      .where(eq(subscriptions.lemonSqueezyId, subscriptionId));

    revalidatePath('/billing');

    return { success: true, message: 'Subscription resumed successfully' };
  } catch (error: any) {
    console.error('Error resuming subscription:', error);
    return { success: false, message: error.message || 'Failed to resume subscription' };
  }
}

/**
 * Processes webhook events from Lemon Squeezy
 */
export async function processWebhookEvent(eventName: string, eventData: unknown) {
  configureLemonSqueezy();

  if (!isSubscriptionWebhook(eventData)) {
    console.error('Invalid webhook event data structure');
    return { success: false, message: 'Invalid webhook event data' };
  }

  const { data, meta } = eventData;

  switch (eventName) {
    case 'subscription_created':
      return await processSubscriptionCreated(data, meta);
    case 'subscription_payment_success':
      return await processSubscriptionPaymentSuccess(data);
    case 'subscription_updated':
      return await processSubscriptionUpdated(data, meta);
    default:
      return { success: true, message: 'Event type not handled' };
  }
}

async function processSubscriptionCreated(data: any, meta: any) {
  try {
    const attributes = data.attributes;
    const customData = meta.custom_data || {};
    const userId = customData.user_id;

    if (!userId) {
      return { success: false, message: 'Missing user_id in custom data' };
    }

    const variantId = attributes.variant_id;

    const [plan] = await listsDb
      .select()
      .from(plans)
      .where(eq(plans.variantId, parseInt(variantId)));

    if (!plan) {
      return { success: false, message: `Plan with variantId ${variantId} not found` };
    }

    const subscriptionData = {
      lemonSqueezyId: data.id,
      orderId: attributes.order_id,
      name: attributes.user_name,
      email: attributes.user_email,
      status: attributes.status,
      statusFormatted: attributes.status_formatted,
      renewsAt: attributes.renews_at,
      endsAt: attributes.ends_at,
      trialEndsAt: attributes.trial_ends_at,
      price: plan.price,
      isUsageBased: !!attributes.first_subscription_item?.is_usage_based,
      isPaused: attributes.pause !== null,
      subscriptionItemId: attributes.first_subscription_item?.id || 0,
      userId,
      planId: plan.id,
    };

    await listsDb.insert(subscriptions).values(subscriptionData).onConflictDoUpdate({
      target: subscriptions.lemonSqueezyId,
      set: subscriptionData,
    });

    // Grant monthly credits if plan includes them
    if (plan.monthlyCredits && plan.monthlyCredits > 0) {
      const createdAt = new Date(attributes.created_at);
      const renewsAt = attributes.renews_at ? new Date(attributes.renews_at) : new Date();

      await grantMonthlyCredits({
        userId,
        subscriptionId: data.id,
        amount: plan.monthlyCredits,
        billingPeriodStart: createdAt,
        billingPeriodEnd: renewsAt,
      });
    }

    revalidatePath('/billing');
    return { success: true, message: `Subscription ${data.id} created successfully` };
  } catch (error: any) {
    console.error('Error processing subscription_created:', error);
    return { success: false, message: error.message || 'Failed to process subscription_created' };
  }
}

async function processSubscriptionUpdated(data: any, meta: any) {
  try {
    const attributes = data.attributes;
    const subscriptionId = data.id;

    const [existingSubscription] = await listsDb
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.lemonSqueezyId, subscriptionId))
      .limit(1);

    if (!existingSubscription) {
      return { success: false, message: `Subscription ${subscriptionId} not found` };
    }

    const variantId = attributes.variant_id;

    const [plan] = await listsDb
      .select()
      .from(plans)
      .where(eq(plans.variantId, parseInt(variantId)));

    if (!plan) {
      return { success: false, message: `Plan with variantId ${variantId} not found` };
    }

    await listsDb
      .update(subscriptions)
      .set({
        status: attributes.status,
        statusFormatted: attributes.status_formatted,
        renewsAt: attributes.renews_at,
        endsAt: attributes.ends_at,
        trialEndsAt: attributes.trial_ends_at,
        isPaused: attributes.pause !== null,
        planId: plan.id,
      })
      .where(eq(subscriptions.lemonSqueezyId, subscriptionId));

    revalidatePath('/billing');
    return { success: true, message: `Subscription ${subscriptionId} updated successfully` };
  } catch (error: any) {
    console.error('Error processing subscription_updated:', error);
    return { success: false, message: error.message || 'Failed to process subscription_updated' };
  }
}

async function processSubscriptionPaymentSuccess(data: any) {
  try {
    const subscriptionId = data.attributes.subscription_id;

    if (!subscriptionId) {
      return { success: false, message: 'Missing subscription_id in payment data' };
    }

    const [existingSubscription] = await listsDb
      .select({
        subscription: subscriptions,
        plan: plans,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(eq(subscriptions.lemonSqueezyId, subscriptionId))
      .limit(1);

    if (!existingSubscription) {
      return { success: false, message: `Subscription ${subscriptionId} not found` };
    }

    await listsDb
      .update(subscriptions)
      .set({ status: 'active', statusFormatted: 'Active' })
      .where(eq(subscriptions.lemonSqueezyId, subscriptionId));

    // Grant monthly credits on RENEWAL only (not initial payment)
    const { subscription, plan } = existingSubscription;
    if (plan.monthlyCredits && plan.monthlyCredits > 0) {
      const subscriptionCreatedAt = new Date(subscription.createdAt);
      const paymentCreatedAt = new Date(data.attributes.created_at);
      const timeDiffMs = paymentCreatedAt.getTime() - subscriptionCreatedAt.getTime();
      const fiveMinutesMs = 5 * 60 * 1000;

      if (timeDiffMs >= fiveMinutesMs) {
        // This is a renewal payment
        const billingPeriodStart = paymentCreatedAt;
        const billingPeriodEnd = new Date(billingPeriodStart);
        if (plan.interval === 'year') {
          billingPeriodEnd.setFullYear(billingPeriodEnd.getFullYear() + (plan.intervalCount || 1));
        } else {
          billingPeriodEnd.setMonth(billingPeriodEnd.getMonth() + (plan.intervalCount || 1));
        }

        await grantMonthlyCredits({
          userId: subscription.userId,
          subscriptionId,
          amount: plan.monthlyCredits,
          billingPeriodStart,
          billingPeriodEnd,
        });
      }
    }

    revalidatePath('/billing');
    return { success: true, message: `Payment processed for subscription ${subscriptionId}` };
  } catch (error: any) {
    console.error('Error processing subscription_payment_success:', error);
    return { success: false, message: error.message || 'Failed to process payment event' };
  }
}

/**
 * Process an order_created webhook event (credit pack purchases)
 */
export async function processOrderCreated(payload: OrderWebhookData): Promise<'success' | 'not_credit_pack' | 'duplicate' | 'error'> {
  const { data, meta } = payload;

  if (!data || !data.attributes || !data.attributes.first_order_item) {
    return 'error';
  }

  try {
    const orderId = data.id;
    const userId = meta.custom_data?.user_id;
    const variantId = data.attributes.first_order_item.variant_id;

    if (!userId || !variantId) {
      return 'error';
    }

    const [plan] = await listsDb
      .select({ creditAmount: plans.creditAmount })
      .from(plans)
      .where(eq(plans.variantId, variantId));

    if (!plan || plan.creditAmount === null || plan.creditAmount <= 0) {
      return 'not_credit_pack';
    }

    // Check if already processed (idempotency)
    const [existingTransaction] = await listsDb
      .select()
      .from(credit_transactions)
      .where(sql`${credit_transactions.meta}->>'orderId' = ${orderId}`);

    if (existingTransaction) {
      return 'duplicate';
    }

    const creditAmount = plan.creditAmount;

    // Record transaction (serves as idempotency key)
    await listsDb.insert(credit_transactions).values({
      userId,
      type: 'purchase',
      amount: String(creditAmount),
      meta: { orderId, variantId },
    });

    // Update user balance (upsert)
    const [existingCredits] = await listsDb
      .select()
      .from(user_credits)
      .where(eq(user_credits.userId, userId));

    if (existingCredits) {
      await listsDb
        .update(user_credits)
        .set({
          balance: String(Number(existingCredits.balance) + creditAmount),
          updatedAt: new Date(),
        })
        .where(eq(user_credits.userId, userId));
    } else {
      await listsDb.insert(user_credits).values({
        userId,
        balance: String(creditAmount),
        updatedAt: new Date(),
      });
    }

    return 'success';
  } catch (error) {
    console.error('Error processing order_created webhook:', error);
    return 'error';
  }
}

/**
 * Grant monthly credits from a subscription (idempotent)
 */
export async function grantMonthlyCredits({
  userId,
  subscriptionId,
  amount,
  billingPeriodStart,
  billingPeriodEnd,
}: {
  userId: string;
  subscriptionId: string;
  amount: number;
  billingPeriodStart: Date;
  billingPeriodEnd: Date;
}): Promise<boolean> {
  try {
    // Idempotency check
    const [existingGrant] = await listsDb
      .select()
      .from(credit_grants)
      .where(
        and(
          eq(credit_grants.subscriptionId, subscriptionId),
          eq(credit_grants.billingPeriodStart, billingPeriodStart)
        )
      );

    if (existingGrant) {
      return false;
    }

    // Record grant
    await listsDb.insert(credit_grants).values({
      userId,
      subscriptionId,
      amount: String(amount),
      billingPeriodStart,
      billingPeriodEnd,
    });

    // Add credits to user balance
    const [existingCredits] = await listsDb
      .select()
      .from(user_credits)
      .where(eq(user_credits.userId, userId));

    if (existingCredits) {
      await listsDb
        .update(user_credits)
        .set({
          balance: String(Number(existingCredits.balance) + amount),
          updatedAt: new Date(),
        })
        .where(eq(user_credits.userId, userId));
    } else {
      await listsDb.insert(user_credits).values({
        userId,
        balance: String(amount),
        updatedAt: new Date(),
      });
    }

    // Audit trail
    await listsDb.insert(credit_transactions).values({
      userId,
      type: 'subscription_grant',
      amount: String(amount),
      meta: {
        subscriptionId,
        billingPeriodStart: billingPeriodStart.toISOString(),
        billingPeriodEnd: billingPeriodEnd.toISOString(),
      },
    });

    return true;
  } catch (error) {
    console.error('Error granting monthly credits:', error);
    return false;
  }
}
