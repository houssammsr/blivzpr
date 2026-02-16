'use client';

import { useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';

/**
 * OAuth Success Page
 * This page is shown in the popup after successful Google OAuth
 * It communicates the result back to the opener window and closes itself
 */
function SuccessContent() {
  const searchParams = useSearchParams();
  const connectionId = searchParams.get('connectionId');
  const email = searchParams.get('email');

  useEffect(() => {
    // Send message to opener window
    if (window.opener) {
      window.opener.postMessage(
        {
          type: 'GOOGLE_OAUTH_SUCCESS',
          connectionId,
          email,
        },
        window.location.origin,
      );

      // Close popup after a short delay
      setTimeout(() => {
        window.close();
      }, 1500);
    }
  }, [connectionId, email]);

  return (
    <div className="bg-background flex min-h-screen items-center justify-center">
      <div className="space-y-4 p-8 text-center">
        <CheckCircle2 className="mx-auto h-16 w-16 text-green-500" />
        <h1 className="text-2xl font-semibold">Connected Successfully!</h1>
        {email && (
          <p className="text-muted-foreground">
            Connected as <span className="font-medium">{email}</span>
          </p>
        )}
        <p className="text-muted-foreground text-sm">This window will close automatically...</p>
      </div>
    </div>
  );
}

export default function GoogleOAuthSuccessPage() {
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
      <SuccessContent />
    </Suspense>
  );
}
