import { Suspense } from 'react';
import { CreditSection } from '@/components/billing/credit-section';
import SubscriptionDetails from '@/components/billing/subscription-details';
import { Separator } from '@/components/ui/separator';

export default function BillingPage() {
  return (
    <div className="space-y-8 pb-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Billing</h1>
        <p className="text-muted-foreground">
          Manage your subscription and credits.
        </p>
      </div>

      <Suspense fallback={<div className="text-muted-foreground">Loading credits...</div>}>
        <CreditSection />
      </Suspense>

      <Separator />

      <Suspense fallback={<div className="text-muted-foreground">Loading subscriptions...</div>}>
        <SubscriptionDetails />
      </Suspense>
    </div>
  );
}
