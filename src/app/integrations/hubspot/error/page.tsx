'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

function HubSpotErrorContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get('error');

  const handleClose = () => {
    if (window.opener) {
      window.opener.postMessage(
        { type: 'HUBSPOT_OAUTH_ERROR', error },
        window.location.origin
      );
    }
    window.close();
  };

  const getErrorMessage = (errorCode: string | null): string => {
    switch (errorCode) {
      case 'access_denied':
        return 'You denied access to your HubSpot account.';
      case 'missing_params':
        return 'Missing required parameters. Please try again.';
      case 'OAuth state expired':
        return 'The authorization request expired. Please try again.';
      default:
        return errorCode || 'An unknown error occurred.';
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center max-w-md px-4">
        <XCircle className="mx-auto h-16 w-16 text-red-500" />
        <h1 className="mt-4 text-2xl font-bold">Connection Failed</h1>
        <p className="mt-2 text-muted-foreground">
          {getErrorMessage(error)}
        </p>
        <Button onClick={handleClose} className="mt-6">
          Close and Try Again
        </Button>
      </div>
    </div>
  );
}

export default function HubSpotErrorPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center">Loading...</div>}>
      <HubSpotErrorContent />
    </Suspense>
  );
}
