import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { listUserHttpApiConnections } from '@/app/data/connections/http-api-connections';
import { HttpApiConnectionList } from '@/components/settings/connections/http-api-connection-list';

export const metadata = {
  title: 'Connections | Blivz',
  description: 'Manage your integrations and connections',
};

export default async function ConnectionsPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect('/login');
  }

  const httpConnections = await listUserHttpApiConnections();

  return (
    <div className="space-y-8 py-8 pt-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Connections</h1>
        <p className="text-muted-foreground">Manage your integrations and API connections.</p>
      </div>

      <div className="max-w-5xl space-y-8">
        <HttpApiConnectionList connections={httpConnections} />
      </div>
    </div>
  );
}
