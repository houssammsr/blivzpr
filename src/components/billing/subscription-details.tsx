import { getUserSubscriptions } from '@/lib/lemonsqueezy/actions';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import SubscriptionActions from './subscription-actions';
import { formatDate, isValidSubscription } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';
import type { Subscription } from '@/db/lists-schema';

type SubscriptionWithPlan = {
  subscription: Subscription;
  plan: {
    id: number;
    name: string;
    price: string;
    interval: string | null;
    intervalCount: number | null;
    isUsageBased: boolean | null;
  };
};

export default async function SubscriptionDetails() {
  const subscriptions = await getUserSubscriptions();

  if (!subscriptions || subscriptions.length === 0) {
    return (
      <>
        <h2 className="mb-4 text-2xl font-bold tracking-tight">Your Subscriptions</h2>
        <Card>
          <CardHeader>
            <CardTitle>No Active Subscription</CardTitle>
            <CardDescription>Choose a plan below to get started</CardDescription>
          </CardHeader>
        </Card>
      </>
    );
  }

  const sortedSubscriptions = [...subscriptions].sort((a, b) => {
    const subA = a.subscription;
    const subB = b.subscription;

    if (subA.status === 'active' && subB.status !== 'active') return -1;
    if (subA.status !== 'active' && subB.status === 'active') return 1;
    if (subA.status === 'paused' && subB.status === 'cancelled') return -1;
    if (subA.status === 'cancelled' && subB.status === 'paused') return 1;

    const dateA = subA.renewsAt || subA.endsAt || '';
    const dateB = subB.renewsAt || subB.endsAt || '';
    return dateB.localeCompare(dateA);
  });

  return (
    <>
      <h2 className="mb-4 text-2xl font-bold tracking-tight">Your Subscriptions</h2>
      <Card>
        <CardContent className="space-y-6">
          {sortedSubscriptions.map((subscriptionData, index) => {
            const { subscription, plan } = subscriptionData;
            return (
              <div key={subscription.lemonSqueezyId}>
                {index > 0 && <Separator className="my-4" />}
                <SubscriptionItem subscription={subscription} plan={plan} />
              </div>
            );
          })}
        </CardContent>
      </Card>
    </>
  );
}

function SubscriptionItem({ subscription, plan }: SubscriptionWithPlan) {
  const status = subscription.status;

  return (
    <div>
      <div className="flex flex-row items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">{plan.name}</h3>
        </div>
        <SubscriptionStatus status={status} />
      </div>

      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          <div className="text-muted-foreground mb-1 text-sm font-medium">Price</div>
          <div className="text-xl font-semibold">
            ${parseFloat(subscription.price) / 100}
            <span className="text-muted-foreground ml-1 text-sm">/ {plan.interval || 'month'}</span>
          </div>
        </div>

        {subscription.renewsAt && (
          <div>
            <div className="text-muted-foreground mb-1 text-sm font-medium">Next billing date</div>
            <div>{formatDate(subscription.renewsAt)}</div>
          </div>
        )}

        {subscription.endsAt && (
          <div>
            <div className="text-muted-foreground mb-1 text-sm font-medium">Subscription ends</div>
            <div>{formatDate(subscription.endsAt)}</div>
          </div>
        )}
      </div>

      {isValidSubscription(status) && (
        <div className="mt-4">
          <SubscriptionActions
            subscription={{
              lemonSqueezyId: subscription.lemonSqueezyId,
              status,
              isPaused: !!subscription.isPaused,
            }}
          />
        </div>
      )}
    </div>
  );
}

function SubscriptionStatus({ status }: { status: string }) {
  switch (status) {
    case 'active':
      return <Badge variant="default">Active</Badge>;
    case 'cancelled':
      return <Badge variant="secondary">Cancelled</Badge>;
    case 'past_due':
      return <Badge variant="destructive">Past Due</Badge>;
    case 'paused':
      return <Badge variant="outline">Paused</Badge>;
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}
