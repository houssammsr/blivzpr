'use client';

import { useState } from 'react';
import { getCheckoutURL } from '@/lib/lemonsqueezy/actions';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import type { Plan } from '@/db/lists-schema';

type PlanSignupButtonProps = {
  variantId: Plan['variantId'];
};

export default function PlanSignupButton({ variantId }: PlanSignupButtonProps) {
  const [isLoading, setIsLoading] = useState(false);

  const handleSignup = async () => {
    setIsLoading(true);

    try {
      const checkoutUrl = await getCheckoutURL(variantId);

      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      } else {
        toast.error('Failed to create checkout');
        setIsLoading(false);
      }
    } catch (error) {
      console.error('Error creating checkout:', error);
      toast.error('Error creating checkout');
      setIsLoading(false);
    }
  };

  return (
    <Button onClick={handleSignup} disabled={isLoading} className="w-full">
      {isLoading ? 'Redirecting...' : 'Subscribe'}
    </Button>
  );
}
