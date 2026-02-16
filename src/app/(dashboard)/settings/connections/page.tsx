import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { listUserHttpApiConnections } from '@/app/data/connections/http-api-connections';
import { HttpApiConnectionList } from '@/components/settings/connections/http-api-connection-list';

export const metadata = {
  title: 'Connections | Apscrape',
  description: 'Manage reusable HTTP API connections',
};

export default async function ConnectionsPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const connections = await listUserHttpApiConnections();

  return (
    <div className="space-y-8 py-8 pt-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Connections</h1>
        <p className="text-muted-foreground">Reusable authentication + allowed hosts for HTTP API enrichment.</p>
      </div>

      <div className="max-w-5xl">
        <HttpApiConnectionList connections={connections} />
      </div>
    </div>
  );
}
