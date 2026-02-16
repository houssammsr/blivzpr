import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { HttpApiConnectionForm } from '@/components/settings/connections/http-api-connection-form';

export const metadata = {
  title: 'New Connection | Apscrape',
  description: 'Create a reusable HTTP API connection',
};

export default async function NewConnectionPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  return (
    <div className="space-y-8 py-8 pt-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">New Connection</h1>
        <p className="text-muted-foreground">Create a reusable connection for HTTP API enrichment.</p>
      </div>

      <div className="max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>Connection details</CardTitle>
            <CardDescription>Secrets are encrypted server-side and never returned to the browser.</CardDescription>
          </CardHeader>
          <CardContent>
            <HttpApiConnectionForm mode="create" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
