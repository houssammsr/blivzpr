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
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Coins, CreditCard, Play, AlertTriangle } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface InsufficientCreditsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableCredits: number;
  requiredCredits: number;
  totalRows: number;
  affordableRows: number;
  costPerTask: number;
  onRunPartial: (rowCount: number) => void;
  isLoading?: boolean;
}

export function InsufficientCreditsDialog({
  open,
  onOpenChange,
  availableCredits,
  requiredCredits,
  totalRows,
  affordableRows,
  costPerTask,
  onRunPartial,
  isLoading = false,
}: InsufficientCreditsDialogProps) {
  const router = useRouter();

  const handlePurchaseCredits = () => {
    onOpenChange(false);
    router.push('/billing');
  };

  const handleRunPartial = () => {
    if (affordableRows > 0) {
      onRunPartial(affordableRows);
    }
  };

  const creditsShort = requiredCredits - availableCredits;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Insufficient Credits
          </DialogTitle>
          <DialogDescription>
            You don&apos;t have enough credits to process all {totalRows} rows.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Credit Summary */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
              <Coins className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="text-muted-foreground">Available</p>
                <p className="font-semibold">{availableCredits} credits</p>
              </div>
            </div>
            <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
              <Coins className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="text-muted-foreground">Required</p>
                <p className="font-semibold">{requiredCredits} credits</p>
              </div>
            </div>
          </div>

          {/* Shortage Info */}
          <Alert variant="destructive" className="border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              You need <strong>{creditsShort} more credits</strong> to process all rows.
              <br />
              <span className="text-xs opacity-80">
                ({costPerTask} credits x {totalRows} rows = {requiredCredits} credits)
              </span>
            </AlertDescription>
          </Alert>

          {/* Partial Run Option */}
          {affordableRows > 0 && (
            <div className="p-3 border rounded-lg bg-primary/5 border-primary/20">
              <p className="text-sm">
                With your current credits, you can process up to{' '}
                <strong className="text-primary">{affordableRows} rows</strong>.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button
            variant="outline"
            onClick={handlePurchaseCredits}
            className="gap-2"
          >
            <CreditCard className="h-4 w-4" />
            Purchase Credits
          </Button>

          {affordableRows > 0 && (
            <Button
              onClick={handleRunPartial}
              disabled={isLoading}
              className="gap-2"
            >
              <Play className="h-4 w-4" />
              Run {affordableRows} Rows
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
