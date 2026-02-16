'use client';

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
import { ShieldAlert, Lock } from 'lucide-react';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateConnection: () => void;
  detectionReason: string;
  fieldName: string;
  location: 'header' | 'query';
};

export function SecretWarningDialog({
  open,
  onOpenChange,
  onCreateConnection,
  detectionReason,
  fieldName,
  location,
}: Props) {
  const locationLabel = location === 'header' ? 'header' : 'query parameter';

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" />
            Security Warning: API Key Detected
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
                <p className="font-medium text-amber-800 dark:text-amber-200">
                  {detectionReason}
                </p>
                <p className="mt-2 text-amber-700 dark:text-amber-300">
                  <span className="font-mono">{fieldName}</span> in {locationLabel}
                </p>
              </div>

              <div className="rounded-lg border p-4">
                <div className="flex items-start gap-3">
                  <Lock className="h-5 w-5 text-foreground mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="font-medium text-foreground">
                      Please create a connection to securely store your API key
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Connections encrypt your credentials server-side for security.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onCreateConnection}>
            Create Connection
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
