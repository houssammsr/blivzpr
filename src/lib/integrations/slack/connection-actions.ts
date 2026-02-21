'use server';

/**
 * Server actions for managing Slack OAuth connections
 */

import { listsDb } from '@/db/lists-drizzle';
import { integrationConnections } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { decrypt } from '@/lib/encryption';
import { revalidatePath } from 'next/cache';

export interface SlackConnectionSummary {
  id: string;
  name: string;
  teamName: string;
  createdAt: Date;
}

interface SlackTokenData {
  access_token: string;
  bot_user_id: string;
  team_id: string;
  team_name: string;
  scope: string;
}

/**
 * Get all Slack connections for the current user
 */
export async function getSlackConnections(): Promise<SlackConnectionSummary[]> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    throw new Error('Unauthorized');
  }

  const connections = await listsDb
    .select()
    .from(integrationConnections)
    .where(
      and(
        eq(integrationConnections.userId, session.user.id),
        eq(integrationConnections.providerKey, 'slack')
      )
    );

  return connections.map((conn) => {
    let teamName = 'Unknown';

    try {
      if (conn.encryptedSecret && conn.iv && conn.tag) {
        const tokenDataStr = decrypt(conn.encryptedSecret, conn.iv, conn.tag);
        const tokenData: SlackTokenData = JSON.parse(tokenDataStr);
        teamName = tokenData.team_name;
      }
    } catch {
      // If decryption fails, use default
    }

    return {
      id: conn.id,
      name: conn.name,
      teamName,
      createdAt: conn.createdAt,
    };
  });
}

/**
 * Get a Slack connection's decrypted token data
 */
export async function getSlackConnectionTokens(
  connectionId: string
): Promise<SlackTokenData | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    throw new Error('Unauthorized');
  }

  const [connection] = await listsDb
    .select()
    .from(integrationConnections)
    .where(
      and(
        eq(integrationConnections.id, connectionId),
        eq(integrationConnections.userId, session.user.id),
        eq(integrationConnections.providerKey, 'slack')
      )
    )
    .limit(1);

  if (!connection || !connection.encryptedSecret || !connection.iv || !connection.tag) {
    return null;
  }

  try {
    const tokenDataStr = decrypt(connection.encryptedSecret, connection.iv, connection.tag);
    return JSON.parse(tokenDataStr);
  } catch {
    return null;
  }
}

/**
 * Delete a Slack connection
 */
export async function deleteSlackConnection(
  connectionId: string
): Promise<{ success: boolean; error?: string }> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return { success: false, error: 'Unauthorized' };
  }

  try {
    await listsDb
      .delete(integrationConnections)
      .where(
        and(
          eq(integrationConnections.id, connectionId),
          eq(integrationConnections.userId, session.user.id),
          eq(integrationConnections.providerKey, 'slack')
        )
      );

    revalidatePath('/settings/connections');
    return { success: true };
  } catch (error) {
    console.error('Failed to delete Slack connection:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Send a message to a Slack channel
 */
export async function sendSlackMessage(
  connectionId: string,
  channel: string,
  text: string
): Promise<{ success: boolean; ts?: string; error?: string }> {
  const tokenData = await getSlackConnectionTokens(connectionId);
  
  if (!tokenData) {
    return { success: false, error: 'Slack connection not found' };
  }

  try {
    const response = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${tokenData.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        channel,
        text,
      }),
    });

    const data = await response.json();

    if (!data.ok) {
      return { success: false, error: data.error || 'Failed to send message' };
    }

    return { success: true, ts: data.ts };
  } catch (error) {
    console.error('Error sending Slack message:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to send message',
    };
  }
}

/**
 * List channels in the connected Slack workspace
 */
export async function listSlackChannels(
  connectionId: string
): Promise<{ success: boolean; channels?: { id: string; name: string }[]; error?: string }> {
  const tokenData = await getSlackConnectionTokens(connectionId);
  
  if (!tokenData) {
    return { success: false, error: 'Slack connection not found' };
  }

  try {
    const response = await fetch('https://slack.com/api/conversations.list?types=public_channel,private_channel&limit=100', {
      headers: {
        'Authorization': `Bearer ${tokenData.access_token}`,
      },
    });

    const data = await response.json();

    if (!data.ok) {
      return { success: false, error: data.error || 'Failed to list channels' };
    }

    const channels = data.channels.map((ch: { id: string; name: string }) => ({
      id: ch.id,
      name: ch.name,
    }));

    return { success: true, channels };
  } catch (error) {
    console.error('Error listing Slack channels:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to list channels',
    };
  }
}
