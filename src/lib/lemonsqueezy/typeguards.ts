import { WebhookPayload, SubscriptionWebhookData, OrderWebhookData } from '@/types/lemonsqueezy';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isWebhookPayload(obj: unknown): obj is WebhookPayload {
  return isObject(obj) && isObject(obj.meta) && typeof obj.meta.event_name === 'string';
}

export function isSubscriptionWebhook(obj: unknown): obj is SubscriptionWebhookData {
  return (
    isWebhookPayload(obj) &&
    isObject(obj.data) &&
    typeof obj.data.id === 'string' &&
    isObject(obj.data.attributes)
  );
}

export function isOrderWebhook(obj: unknown): obj is OrderWebhookData {
  return (
    isWebhookPayload(obj) &&
    isObject(obj.data) &&
    typeof obj.data.id === 'string' &&
    isObject(obj.data.attributes) &&
    isObject(obj.data.attributes.first_order_item) &&
    typeof obj.data.attributes.first_order_item.variant_id === 'number'
  );
}
