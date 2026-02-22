'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

import { SlackOAuthButton } from '@/components/integrations/slack';
import { HubSpotOAuthButton } from '@/components/integrations/hubspot';

interface OAuthConnection {
  id: string;
  provider: string;
  name: string;
  createdAt: Date;
}

interface OAuthConnectionListProps {
  slackConnections: OAuthConnection[];
  hubspotConnections: OAuthConnection[];
  googleConnections: OAuthConnection[];
  onDeleteSlack: (id: string) => Promise<{ success: boolean; error?: string }>;
  onDeleteHubspot: (id: string) => Promise<{ success: boolean; error?: string }>;
  onDeleteGoogle: (id: string) => Promise<{ success: boolean; error?: string }>;
}

export function OAuthConnectionList({
  slackConnections,
  hubspotConnections,
  googleConnections,
  onDeleteSlack,
  onDeleteHubspot,
  onDeleteGoogle,
}: OAuthConnectionListProps) {
  const router = useRouter();
  const [isConnecting, setIsConnecting] = useState(false);

  const handleSlackSuccess = (connectionId: string, workspace: string) => {
    setIsConnecting(false);
    toast.success(`Connected to ${workspace}`);
    router.refresh();
  };

  const handleHubSpotSuccess = (connectionId: string, portal: string) => {
    setIsConnecting(false);
    toast.success(`Connected to ${portal}`);
    router.refresh();
  };

  const handleDelete = async (
    id: string,
    provider: string,
    deleteFn: (id: string) => Promise<{ success: boolean; error?: string }>
  ) => {
    const result = await deleteFn(id);
    if (!result.success) {
      toast.error(result.error || 'Failed to delete');
      return;
    }
    toast.success(`${provider} connection deleted`);
    router.refresh();
  };

  const renderConnectionCard = (
    connection: OAuthConnection,
    provider: string,
    logo: string,
    deleteFn: (id: string) => Promise<{ success: boolean; error?: string }>
  ) => (
    <Card key={connection.id} className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <img src={logo} alt={provider} className="h-8 w-8" />
            <div>
              <CardTitle className="text-base">{connection.name}</CardTitle>
              <CardDescription className="text-xs">
                Connected {new Date(connection.createdAt).toLocaleDateString()}
              </CardDescription>
            </div>
          </div>
          <Badge variant="secondary">{provider}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm" className="w-full">
              Disconnect
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Disconnect {provider}?</AlertDialogTitle>
              <AlertDialogDescription>
                This will remove access. You can reconnect anytime.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => handleDelete(connection.id, provider, deleteFn)}
              >
                Disconnect
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );

  const allConnections = [
    ...slackConnections.map(c => ({ ...c, provider: 'Slack', logo: '/integrations/slack.svg', deleteFn: onDeleteSlack })),
    ...hubspotConnections.map(c => ({ ...c, provider: 'HubSpot', logo: '/integrations/hubspot.svg', deleteFn: onDeleteHubspot })),
    ...googleConnections.map(c => ({ ...c, provider: 'Google', logo: '/integrations/google.svg', deleteFn: onDeleteGoogle })),
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">OAuth Connections</h2>
          <p className="text-sm text-muted-foreground">
            Connect your accounts to sync data or send notifications.
          </p>
        </div>
      </div>

      {/* Connect buttons */}
      <div className="flex flex-wrap gap-3">
        <div className="w-48">
          <SlackOAuthButton
            onSuccess={handleSlackSuccess}
            onError={(err) => toast.error(err)}
            buttonText="Connect Slack"
          />
        </div>
        <div className="w-48">
          <HubSpotOAuthButton
            onSuccess={handleHubSpotSuccess}
            onError={(err) => toast.error(err)}
            buttonText="Connect HubSpot"
          />
        </div>
      </div>

      {/* Connected accounts */}
      {allConnections.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No OAuth connections yet</CardTitle>
            <CardDescription>
              Connect Slack to send notifications, or HubSpot to sync CRM data.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {allConnections.map((c) =>
            renderConnectionCard(
              { id: c.id, provider: c.provider, name: c.name, createdAt: c.createdAt },
              c.provider,
              c.logo,
              c.deleteFn
            )
          )}
        </div>
      )}
    </div>
  );
}
