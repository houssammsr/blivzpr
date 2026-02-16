'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, CheckCircle, Loader2, ShieldAlert } from 'lucide-react';
import { submitHostReviewRequest } from '@/lib/http-api/host-validation-actions';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  host: string;
  endpoint: string;
};

export function HostReviewRequestDialog({ open, onOpenChange, host, endpoint }: Props) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setError(null);

    const result = await submitHostReviewRequest(host, endpoint);

    setIsSubmitting(false);

    if (result.success) {
      setSubmitted(true);
    } else {
      setError(result.error);
    }
  };

  const handleClose = () => {
    onOpenChange(false);
    // Reset state after dialog closes
    setTimeout(() => {
      setSubmitted(false);
      setError(null);
    }, 200);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
            Host Not Allowed
          </DialogTitle>
          <DialogDescription>
            For security reasons, this endpoint requires review.
          </DialogDescription>
        </DialogHeader>

        {!submitted ? (
          <>
            <div className="space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-amber-800 dark:text-amber-200">
                      The host <span className="font-mono">{host}</span> is not in our approved list.
                    </p>
                    <p className="mt-1 text-amber-700 dark:text-amber-300">
                      We review new API hosts to ensure they&apos;re safe and legitimate. This usually takes just a few minutes.
                    </p>
                  </div>
                </div>
              </div>

              <div className="text-sm text-muted-foreground">
                <p className="font-medium mb-1">Endpoint you&apos;re trying to reach:</p>
                <code className="block bg-muted px-3 py-2 rounded text-xs break-all">
                  {endpoint}
                </code>
              </div>
            </div>

            {error && (
              <div className="text-sm text-destructive">{error}</div>
            )}

            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button onClick={handleSubmit} disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Request Review
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="py-6 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center">
                <CheckCircle className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="font-medium text-lg">Request Submitted!</p>
                <p className="text-sm text-muted-foreground mt-1">
                  We&apos;ll review <span className="font-mono">{host}</span> shortly.
                  <br />
                  You&apos;ll be able to use this endpoint once approved.
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button onClick={handleClose} className="w-full sm:w-auto">
                Got it
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
