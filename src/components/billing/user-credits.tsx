'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getCreditCheckoutURL } from '@/lib/lemonsqueezy/actions';
import { toast } from 'sonner';
import { formatDate } from '@/lib/utils';

type SubscriptionInfo = {
  planName: string;
  monthlyCredits: number;
  renewsAt: string | null;
  interval: string;
};

type TrialCreditsInfo = {
  balance: number;
  expiresAt: Date;
};

type UserCreditsProps = {
  userId: string;
  balance: number;
  purchasedBalance: number;
  creditPacks: Array<{
    id: number;
    name: string;
    price: string;
    variantId: number;
    creditAmount: number;
  }>;
  subscriptionInfo?: SubscriptionInfo | null;
  trialCreditsInfo?: TrialCreditsInfo | null;
  hasActiveSubscription?: boolean;
};

export function UserCredits({
  userId,
  balance,
  purchasedBalance,
  creditPacks,
  subscriptionInfo,
  trialCreditsInfo,
  hasActiveSubscription = false,
}: UserCreditsProps) {
  const [isLoading, setIsLoading] = useState<number | null>(null);

  const handleBuyCredits = async (variantId: number) => {
    setIsLoading(variantId);

    try {
      const checkoutUrl = await getCreditCheckoutURL(variantId);

      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      } else {
        toast.error('Failed to create checkout');
        setIsLoading(null);
      }
    } catch (error) {
      console.error('Error creating checkout:', error);
      toast.error('Error creating checkout');
      setIsLoading(null);
    }
  };

  return (
    <div>
      <h2 className="mb-4 text-2xl font-bold tracking-tight">Credits</h2>

      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Main Credit Balance */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Your Credit Balance</CardTitle>
            <CardDescription>1 credit per row</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center">
              <div className="text-3xl font-bold">{balance.toLocaleString()}</div>
              <div className="text-muted-foreground ml-2 text-lg">credits available</div>
            </div>
            {trialCreditsInfo && purchasedBalance > 0 && (
              <div className="text-muted-foreground mt-3 text-sm">
                <span>{purchasedBalance.toLocaleString()} purchased</span>
                <span className="mx-2">+</span>
                <span>{trialCreditsInfo.balance.toLocaleString()} trial</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Trial Credits */}
        {trialCreditsInfo && (
          <Card className="border-amber-500/20 bg-amber-500/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">Trial Credits</CardTitle>
              <CardDescription>
                You have {trialCreditsInfo.balance.toLocaleString()} free trial credits
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground text-sm">
                Expires:{' '}
                <span className="font-medium text-amber-600">
                  {formatDate(trialCreditsInfo.expiresAt.toISOString())}
                </span>
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                Trial credits are used first before purchased credits.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Subscription Credits */}
        {subscriptionInfo && (
          <Card className="border-primary/20 bg-primary/5">
            <CardHeader>
              <CardTitle className="text-lg">Subscription Credits</CardTitle>
              <CardDescription>
                Your {subscriptionInfo.planName} plan includes{' '}
                {subscriptionInfo.monthlyCredits.toLocaleString()} credits each{' '}
                {subscriptionInfo.interval}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {subscriptionInfo.renewsAt && (
                <p className="text-muted-foreground text-sm">
                  Next credit renewal:{' '}
                  <span className="font-medium">{formatDate(subscriptionInfo.renewsAt)}</span>
                </p>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {creditPacks.length > 0 && (
        <div>
          <h3 className="mb-4 text-lg font-medium">Purchase More Credits</h3>

          {!hasActiveSubscription ? (
            <Card className="border-muted">
              <CardContent className="py-8 text-center">
                <p className="text-muted-foreground">
                  Credit packs are available for Pro plan subscribers.
                </p>
                <p className="text-muted-foreground mt-1 text-sm">
                  Subscribe to a plan to purchase additional credits.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {creditPacks.map(pack => (
                <Card key={pack.id}>
                  <CardHeader>
                    <CardTitle>{pack.name}</CardTitle>
                    <CardDescription>One-time purchase</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">${parseFloat(pack.price) / 100}</div>
                    <div className="text-muted-foreground">{pack.creditAmount} credits</div>
                  </CardContent>
                  <CardFooter>
                    <Button
                      className="w-full"
                      onClick={() => handleBuyCredits(pack.variantId)}
                      disabled={isLoading === pack.variantId}
                    >
                      {isLoading === pack.variantId ? 'Processing...' : 'Buy Credits'}
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
