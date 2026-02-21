'use server';

/**
 * Server actions for managing HubSpot OAuth connections
 */

import { listsDb } from '@/db/lists-drizzle';
import { integrationConnections } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { decrypt } from '@/lib/encryption';
import { revalidatePath } from 'next/cache';

export interface HubSpotConnectionSummary {
  id: string;
  name: string;
  hubDomain: string;
  createdAt: Date;
  isExpired: boolean;
}

interface HubSpotTokenData {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  hub_id: number;
  hub_domain: string;
  user: string;
}

/**
 * Get all HubSpot connections for the current user
 */
export async function getHubSpotConnections(): Promise<HubSpotConnectionSummary[]> {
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
        eq(integrationConnections.providerKey, 'hubspot')
      )
    );

  return connections.map((conn) => {
    let hubDomain = 'Unknown';
    let isExpired = false;

    try {
      if (conn.encryptedSecret && conn.iv && conn.tag) {
        const tokenDataStr = decrypt(conn.encryptedSecret, conn.iv, conn.tag);
        const tokenData: HubSpotTokenData = JSON.parse(tokenDataStr);
        hubDomain = tokenData.hub_domain;
        isExpired = Date.now() > tokenData.expires_at;
      }
    } catch {
      // If decryption fails, mark as expired
      isExpired = true;
    }

    return {
      id: conn.id,
      name: conn.name,
      hubDomain,
      createdAt: conn.createdAt,
      isExpired,
    };
  });
}

/**
 * Get a HubSpot connection's decrypted token data
 */
export async function getHubSpotConnectionTokens(
  connectionId: string
): Promise<HubSpotTokenData | null> {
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
        eq(integrationConnections.providerKey, 'hubspot')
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
 * Delete a HubSpot connection
 */
export async function deleteHubSpotConnection(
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
          eq(integrationConnections.providerKey, 'hubspot')
        )
      );

    revalidatePath('/settings/connections');
    return { success: true };
  } catch (error) {
    console.error('Failed to delete HubSpot connection:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
