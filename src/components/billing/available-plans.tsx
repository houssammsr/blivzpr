import { syncPlans } from '@/lib/lemonsqueezy/actions';
import { listsDb } from '@/db/lists-drizzle';
import { plans, type Plan } from '@/db/lists-schema';
import { isNull } from 'drizzle-orm';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import PlanSignupButton from './plan-signup-button';

export default async function AvailablePlans() {
  // Ensure plans are synced from LemonSqueezy
  await syncPlans();

  // Get all subscription plans (exclude credit packs)
  const availablePlans: Plan[] = await listsDb
    .select()
    .from(plans)
    .where(isNull(plans.creditAmount));

  if (!availablePlans || availablePlans.length === 0) {
    return (
      <div className="py-12 text-center">
        <h3 className="text-lg font-medium">No subscription plans available</h3>
        <p className="text-muted-foreground mt-2">Please check back later</p>
      </div>
    );
  }

  // Sort plans by sort order or price
  const sortedPlans = [...availablePlans].sort((a, b) => {
    if (a.sort !== null && b.sort !== null) {
      return a.sort - b.sort;
    }
    return parseFloat(a.price) - parseFloat(b.price);
  });

  return (
    <div>
      <h2 className="mb-6 text-2xl font-bold tracking-tight">Available Plans</h2>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {sortedPlans.map(plan => (
          <PlanCard key={plan.id} plan={plan} />
        ))}
      </div>
    </div>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  const price = parseFloat(plan.price) / 100;
  const interval = plan.interval || 'month';

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle className="text-2xl">{plan.name}</CardTitle>
        {plan.description ? (
          <div
            className="text-muted-foreground text-sm"
            dangerouslySetInnerHTML={{ __html: plan.description }}
          />
        ) : (
          <CardDescription>No description available</CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex-grow">
        <div className="text-3xl font-bold">
          ${price}
          <span className="text-muted-foreground ml-1 text-base font-normal">/ {interval}</span>
        </div>

        {plan.monthlyCredits && plan.monthlyCredits > 0 && (
          <p className="mt-2 text-sm font-medium text-primary">
            Includes {plan.monthlyCredits.toLocaleString()} credits/{interval}
          </p>
        )}

        {plan.trialIntervalCount && plan.trialIntervalCount > 0 && (
          <p className="text-muted-foreground mt-2 text-sm">
            Includes {plan.trialIntervalCount} {plan.trialInterval}
            {plan.trialIntervalCount > 1 ? 's' : ''} free trial
          </p>
        )}
      </CardContent>
      <CardFooter>
        <PlanSignupButton variantId={plan.variantId} />
      </CardFooter>
    </Card>
  );
}
