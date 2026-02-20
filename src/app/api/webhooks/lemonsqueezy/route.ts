import crypto from 'node:crypto';
import { processWebhookEvent, processOrderCreated } from '@/lib/lemonsqueezy/actions';
import {
  isWebhookPayload,
  isSubscriptionWebhook,
  isOrderWebhook,
} from '@/lib/lemonsqueezy/typeguards';

export async function POST(request: Request) {
  if (!process.env.LEMONSQUEEZY_WEBHOOK_SECRET) {
    return new Response('Lemon Squeezy Webhook Secret not set in .env', {
      status: 500,
    });
  }

  // Verify the request is from Lemon Squeezy
  const rawBody = await request.text();
  const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  const signature = Buffer.from(request.headers.get('X-Signature') ?? '', 'hex');
  const hmac = Buffer.from(
    crypto.createHmac('sha256', secret).update(rawBody).digest('hex'),
    'hex',
  );

  if (!crypto.timingSafeEqual(hmac, signature)) {
    return new Response('Invalid signature', { status: 400 });
  }

  try {
    const data = JSON.parse(rawBody) as unknown;

    if (!isWebhookPayload(data)) {
      return new Response('Invalid webhook payload structure', { status: 400 });
    }

    const eventName = data.meta.event_name;

    // Process subscription events
    if (
      eventName === 'subscription_created' ||
      eventName === 'subscription_updated' ||
      eventName === 'subscription_payment_success'
    ) {
      if (isSubscriptionWebhook(data)) {
        await processWebhookEvent(eventName, data);
        return new Response('Subscription event processed', { status: 200 });
      }
      return new Response('Invalid subscription webhook data', { status: 400 });
    }
    // Process order events
    else if (eventName === 'order_created') {
      if (isOrderWebhook(data)) {
        const result = await processOrderCreated(data);
        switch (result) {
          case 'success':
            return new Response('Order created event processed', { status: 200 });
          case 'not_credit_pack':
            return new Response('Not a credit pack order', { status: 200 });
          case 'duplicate':
            return new Response('Order already processed', { status: 409 });
          default:
            return new Response('Error processing order', { status: 500 });
        }
      }
      return new Response('Invalid order webhook data', { status: 400 });
    }
    // Ignore other event types
    else {
      return new Response('Event type not processed', { status: 200 });
    }
  } catch (error: unknown) {
    console.error('Error processing webhook:', error);
    return new Response(
      `Error processing webhook: ${error instanceof Error ? error.message : 'Unknown error'}`,
      { status: 500 },
    );
  }
}
