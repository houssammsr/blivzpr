'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertTriangle, Key, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface RateLimitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rowCount: number;
}

const MAX_ROWS_NON_BYOK = 25;

export function RateLimitDialog({
  open,
  onOpenChange,
  rowCount,
}: RateLimitDialogProps) {
  const router = useRouter();

  const handleGoToApiKeys = () => {
    onOpenChange(false);
    router.push('/settings/api-keys');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Row Limit Exceeded
          </DialogTitle>
          <DialogDescription>
            Your list has {rowCount} rows, which exceeds the {MAX_ROWS_NON_BYOK}-row limit for system API usage.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="text-sm text-muted-foreground">
            <p>
              Due to rate limits from LLM providers, we currently allow up to <strong>{MAX_ROWS_NON_BYOK} rows</strong> when 
              using our system APIs. Please use non-BYOK options only for testing with smaller datasets.
            </p>
          </div>

          {/* BYOK Solution - highlighted */}
          <Alert className="border-primary/50 bg-primary/5">
            <Key className="h-4 w-4 text-primary" />
            <AlertTitle className="text-primary font-semibold">
              Use Your Own API Keys (BYOK)
            </AlertTitle>
            <AlertDescription className="mt-2 space-y-3">
              <p className="text-sm text-muted-foreground">
                Add your own API keys and select a <strong>BYOK provider</strong> (e.g., &quot;OpenAI (BYOK)&quot;)
                to process unlimited rows without restrictions.
              </p>
              <Button 
                onClick={handleGoToApiKeys} 
                className="w-full gap-2"
              >
                <Key className="h-4 w-4" />
                Set Up API Keys
                <ArrowRight className="h-4 w-4 ml-auto" />
              </Button>
            </AlertDescription>
          </Alert>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { MAX_ROWS_NON_BYOK };
