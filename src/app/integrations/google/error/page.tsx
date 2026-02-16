'use client';

import { useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * OAuth Error Page
 * This page is shown in the popup when Google OAuth fails
 * It communicates the error back to the opener window
 */
function ErrorContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get('error') || 'Unknown error';

  useEffect(() => {
    // Send error message to opener window
    if (window.opener) {
      window.opener.postMessage(
        {
          type: 'GOOGLE_OAUTH_ERROR',
          error,
        },
        window.location.origin,
      );
    }
  }, [error]);

  const getErrorMessage = (errorCode: string): string => {
    switch (errorCode) {
      case 'access_denied':
        return 'You denied access to your Google account.';
      case 'missing_params':
        return 'Missing required parameters. Please try again.';
      case 'OAuth state expired':
        return 'The authorization request expired. Please try again.';
      case 'No refresh token received. User may need to revoke app access and try again.':
        return 'Unable to get full access. Please revoke app access in your Google account settings and try again.';
      default:
        return `An error occurred: ${errorCode}`;
    }
  };

  const handleClose = () => {
    window.close();
  };

  const handleRetry = () => {
    // Close this popup - the parent window can initiate a new OAuth flow
    if (window.opener) {
      window.opener.postMessage(
        {
          type: 'GOOGLE_OAUTH_RETRY',
        },
        window.location.origin,
      );
    }
    window.close();
  };

  return (
    <div className="bg-background flex min-h-screen items-center justify-center">
      <div className="max-w-md space-y-4 p-8 text-center">
        <XCircle className="mx-auto h-16 w-16 text-red-500" />
        <h1 className="text-2xl font-semibold">Connection Failed</h1>
        <p className="text-muted-foreground">{getErrorMessage(error)}</p>
        <div className="flex justify-center gap-3 pt-4">
          <Button variant="outline" onClick={handleClose}>
            Close
          </Button>
          <Button onClick={handleRetry}>Try Again</Button>
        </div>
      </div>
    </div>
  );
}

export default function GoogleOAuthErrorPage() {
  return (
    <Suspense
      fallback={
        <div className="bg-background flex min-h-screen items-center justify-center">
          <div className="space-y-4 p-8 text-center">
            <div className="text-muted-foreground">Loading...</div>
          </div>
        </div>
      }
    >
      <ErrorContent />
    </Suspense>
  );
}
