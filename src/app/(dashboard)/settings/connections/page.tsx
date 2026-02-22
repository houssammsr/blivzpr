import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { listUserHttpApiConnections } from '@/app/data/connections/http-api-connections';
import { HttpApiConnectionList } from '@/components/settings/connections/http-api-connection-list';
import { OAuthConnectionList } from '@/components/settings/connections/oauth-connection-list';
import { getSlackConnections, deleteSlackConnection } from '@/lib/integrations/slack';
import { getHubSpotConnections, deleteHubSpotConnection } from '@/lib/integrations/hubspot';
import { getGoogleConnections, revokeGoogleConnection } from '@/lib/integrations/google/connection-actions';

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

  // Fetch all connections in parallel
  const [httpConnections, slackConnections, hubspotConnections, googleConnections] = await Promise.all([
    listUserHttpApiConnections(),
    getSlackConnections().catch(() => []),
    getHubSpotConnections().catch(() => []),
    getGoogleConnections().catch(() => []),
  ]);

  return (
    <div className="space-y-8 py-8 pt-0">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Connections</h1>
        <p className="text-muted-foreground">Manage your integrations and API connections.</p>
      </div>

      <div className="max-w-5xl space-y-8">
        {/* OAuth Connections */}
        <OAuthConnectionList
          slackConnections={slackConnections.map(c => ({
            id: c.id,
            provider: 'slack',
            name: c.name,
            createdAt: c.createdAt,
          }))}
          hubspotConnections={hubspotConnections.map(c => ({
            id: c.id,
            provider: 'hubspot',
            name: c.name,
            createdAt: c.createdAt,
          }))}
          googleConnections={googleConnections.map(c => ({
            id: c.id,
            provider: 'google',
            name: c.googleEmail,
            createdAt: c.createdAt,
          }))}
          onDeleteSlack={deleteSlackConnection}
          onDeleteHubspot={deleteHubSpotConnection}
          onDeleteGoogle={revokeGoogleConnection}
        />

        {/* HTTP API Connections */}
        <HttpApiConnectionList connections={httpConnections} />
      </div>
    </div>
  );
}
