import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SubscriptionDetails from '@/components/billing/subscription-details';
import AvailablePlans from '@/components/billing/available-plans';
import { CreditSection } from '@/components/billing/credit-section';

export const dynamic = 'force-dynamic';

export default function BillingPage() {
  return (
    <div className="space-y-8 pb-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Billing</h1>
        <p className="text-muted-foreground">
          Manage your subscription and billing information.
        </p>
      </div>

      <Tabs defaultValue="subscriptions" className="w-full">
        <TabsList className="mb-8 grid w-full grid-cols-2">
          <TabsTrigger value="subscriptions">Subscriptions</TabsTrigger>
          <TabsTrigger value="credits">Credits</TabsTrigger>
        </TabsList>

        <TabsContent value="subscriptions" className="space-y-8">
          <Suspense fallback={<Skeleton className="h-28 w-full" />}>
            <SubscriptionDetails />
          </Suspense>

          <Suspense
            fallback={
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-64 w-full" />
                ))}
              </div>
            }
          >
            <AvailablePlans />
          </Suspense>
        </TabsContent>

        <TabsContent value="credits" className="space-y-8">
          <Suspense fallback={<CreditsSkeleton />}>
            <CreditSection />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CreditsSkeleton() {
  return (
    <div className="space-y-6">
      <div>
        <Skeleton className="mb-2 h-8 w-48" />
        <Skeleton className="mb-6 h-28 w-full" />
      </div>
      <div>
        <Skeleton className="mb-4 h-6 w-32" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    </div>
  );
}
