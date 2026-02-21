'use client';

import { useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle } from 'lucide-react';

function HubSpotSuccessContent() {
  const searchParams = useSearchParams();
  const connectionId = searchParams.get('connectionId');
  const portal = searchParams.get('portal');

  useEffect(() => {
    // Notify opener window
    if (window.opener && connectionId && portal) {
      window.opener.postMessage(
        {
          type: 'HUBSPOT_OAUTH_SUCCESS',
          connectionId,
          portal,
        },
        window.location.origin
      );

      // Close popup after short delay
      setTimeout(() => window.close(), 1500);
    }
  }, [connectionId, portal]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center">
        <CheckCircle className="mx-auto h-16 w-16 text-green-500" />
        <h1 className="mt-4 text-2xl font-bold">Connected!</h1>
        <p className="mt-2 text-muted-foreground">
          Successfully connected to {portal || 'HubSpot'}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">
          This window will close automatically...
        </p>
      </div>
    </div>
  );
}

export default function HubSpotSuccessPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center">Loading...</div>}>
      <HubSpotSuccessContent />
    </Suspense>
  );
}
