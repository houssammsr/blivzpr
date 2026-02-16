import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect, notFound } from 'next/navigation';

import { getUserHttpApiConnection } from '@/app/data/connections/http-api-connections';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { HttpApiConnectionForm } from '@/components/settings/connections/http-api-connection-form';

export const metadata = {
  title: 'Edit Connection | Apscrape',
  description: 'Edit a reusable HTTP API connection',
};

export default async function EditConnectionPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const { id } = await params;
  const connection = await getUserHttpApiConnection(id);

  if (!connection) {
    notFound();
  }

  return (
    <div className="space-y-8 py-8 pt-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Edit Connection</h1>
        <p className="text-muted-foreground">Update metadata and optionally rotate the secret.</p>
      </div>

      <div className="max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>{connection.name}</CardTitle>
            <CardDescription>Secrets are never shown. Use “Rotate secret” to update credentials.</CardDescription>
          </CardHeader>
          <CardContent>
            <HttpApiConnectionForm mode="edit" connection={connection} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
