'use client';

import { useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle } from 'lucide-react';

function SlackSuccessContent() {
  const searchParams = useSearchParams();
  const connectionId = searchParams.get('connectionId');
  const workspace = searchParams.get('workspace');

  useEffect(() => {
    // Notify opener window
    if (window.opener && connectionId && workspace) {
      window.opener.postMessage(
        {
          type: 'SLACK_OAUTH_SUCCESS',
          connectionId,
          workspace,
        },
        window.location.origin
      );

      // Close popup after short delay
      setTimeout(() => window.close(), 1500);
    }
  }, [connectionId, workspace]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center">
        <CheckCircle className="mx-auto h-16 w-16 text-green-500" />
        <h1 className="mt-4 text-2xl font-bold">Connected!</h1>
        <p className="mt-2 text-muted-foreground">
          Successfully connected to {workspace || 'Slack'}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">
          This window will close automatically...
        </p>
      </div>
    </div>
  );
}

export default function SlackSuccessPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center">Loading...</div>}>
      <SlackSuccessContent />
    </Suspense>
  );
}
