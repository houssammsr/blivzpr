import { type Subscription, type Variant, type Price } from '@lemonsqueezy/lemonsqueezy.js';

export type SubscriptionStatusType = Subscription['data']['attributes']['status'];

export type LemonSqueezyVariant = Variant['data'];
export type LemonSqueezyPrice = Price['data'];

// Webhook payload types
export interface WebhookPayload {
  meta: {
    event_name: string;
    custom_data?: {
      user_id: string;
    };
  };
  data: unknown;
}

export interface SubscriptionWebhookData extends WebhookPayload {
  data: {
    id: string;
    attributes: Subscription['data']['attributes'];
  };
}

export interface OrderWebhookData extends WebhookPayload {
  data: {
    id: string;
    attributes: {
      store_id: number;
      customer_id: number;
      identifier: string;
      order_number: number;
      user_name: string;
      user_email: string;
      currency: string;
      currency_rate: string;
      subtotal: number;
      discount_total: number;
      tax: number;
      total: number;
      subtotal_usd: number;
      discount_total_usd: number;
      tax_usd: number;
      total_usd: number;
      status: string;
      status_formatted: string;
      refunded: boolean;
      refunded_at: string | null;
      first_order_item: {
        id: number;
        order_id: number;
        product_id: number;
        variant_id: number;
        product_name: string;
        variant_name: string;
        price: number;
        created_at: string;
        updated_at: string;
      };
      created_at: string;
      updated_at: string;
    };
  };
}
