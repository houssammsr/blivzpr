'use client';

import { useState } from 'react';
import {
  cancelSubscription,
  pauseSubscription,
  resumeSubscription,
} from '@/lib/lemonsqueezy/actions';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { ChevronDown, Pause, Play, XCircle } from 'lucide-react';

type SubscriptionAction = {
  lemonSqueezyId: string;
  status: string;
  isPaused: boolean;
};

export default function SubscriptionActions({
  subscription,
}: {
  subscription: SubscriptionAction;
}) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [actionType, setActionType] = useState<'cancel' | 'pause' | 'resume' | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const canCancel = subscription.status === 'active';
  const canPause = subscription.status === 'active' && !subscription.isPaused;
  const canResume = subscription.status === 'paused' && subscription.isPaused;

  const handleAction = async () => {
    if (!actionType) return;

    setIsLoading(true);
    try {
      let result;

      if (actionType === 'cancel') {
        result = await cancelSubscription(subscription.lemonSqueezyId);
        if (result.success) toast.success('Subscription cancelled successfully');
      } else if (actionType === 'pause') {
        result = await pauseSubscription(subscription.lemonSqueezyId);
        if (result.success) toast.success('Subscription paused successfully');
      } else if (actionType === 'resume') {
        result = await resumeSubscription(subscription.lemonSqueezyId);
        if (result.success) toast.success('Subscription resumed successfully');
      }

      if (!result?.success) {
        toast.error(result?.message || 'An error occurred');
      }
    } catch (error) {
      toast.error('Failed to perform action');
      console.error(error);
    } finally {
      setIsLoading(false);
      setIsConfirmOpen(false);
      setActionType(null);
    }
  };

  const openConfirm = (action: 'cancel' | 'pause' | 'resume') => {
    setActionType(action);
    setIsConfirmOpen(true);
  };

  return (
    <>
      <div className="flex space-x-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              Manage Subscription <ChevronDown className="ml-2 h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canPause && (
              <DropdownMenuItem onClick={() => openConfirm('pause')}>
                <Pause className="mr-2 h-4 w-4" />
                Pause Subscription
              </DropdownMenuItem>
            )}

            {canResume && (
              <DropdownMenuItem onClick={() => openConfirm('resume')}>
                <Play className="mr-2 h-4 w-4" />
                Resume Subscription
              </DropdownMenuItem>
            )}

            {canCancel && (
              <DropdownMenuItem
                onClick={() => openConfirm('cancel')}
                className="text-destructive focus:text-destructive"
              >
                <XCircle className="mr-2 h-4 w-4" />
                Cancel Subscription
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {actionType === 'cancel' && 'Cancel Subscription'}
              {actionType === 'pause' && 'Pause Subscription'}
              {actionType === 'resume' && 'Resume Subscription'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {actionType === 'cancel' &&
                'Are you sure you want to cancel your subscription? You will still have access until the end of your current billing period.'}
              {actionType === 'pause' &&
                "Are you sure you want to pause your subscription? You won't be billed until you resume."}
              {actionType === 'resume' &&
                'Are you ready to resume your subscription? Billing will continue on your next scheduled date.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleAction}
              disabled={isLoading}
              className={actionType === 'cancel' ? 'bg-destructive hover:bg-destructive/90' : ''}
            >
              {isLoading ? 'Processing...' : 'Confirm'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
