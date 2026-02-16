'use server';

/**
 * Server actions for managing Google OAuth connections
 * CRUD operations for google_oauth_connections table
 */

import { listsDb } from '@/db/lists-drizzle';
import { googleOAuthConnections, GoogleOAuthConnection } from '@/db/schema';
import { eq, and, isNull, desc } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';

export interface GoogleConnectionSummary {
  id: string;
  googleEmail: string;
  googleName: string | null;
  createdAt: Date;
  isExpired: boolean;
}

/**
 * Get all active Google OAuth connections for the current user
 */
export async function getGoogleConnections(): Promise<GoogleConnectionSummary[]> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    throw new Error('Unauthorized');
  }

  const connections = await listsDb
    .select({
      id: googleOAuthConnections.id,
      googleEmail: googleOAuthConnections.googleEmail,
      googleName: googleOAuthConnections.googleName,
      createdAt: googleOAuthConnections.createdAt,
      tokenExpiresAt: googleOAuthConnections.tokenExpiresAt,
    })
    .from(googleOAuthConnections)
    .where(
      and(
        eq(googleOAuthConnections.userId, session.user.id),
        isNull(googleOAuthConnections.revokedAt)
      )
    )
    .orderBy(desc(googleOAuthConnections.createdAt));

  return connections.map((conn) => ({
    id: conn.id,
    googleEmail: conn.googleEmail,
    googleName: conn.googleName,
    createdAt: conn.createdAt,
    isExpired: conn.tokenExpiresAt ? conn.tokenExpiresAt < new Date() : false,
  }));
}

/**
 * Get a specific Google OAuth connection by ID
 * Validates ownership by current user
 */
export async function getGoogleConnection(
  connectionId: string
): Promise<GoogleOAuthConnection | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    throw new Error('Unauthorized');
  }

  const [connection] = await listsDb
    .select()
    .from(googleOAuthConnections)
    .where(
      and(
        eq(googleOAuthConnections.id, connectionId),
        eq(googleOAuthConnections.userId, session.user.id),
        isNull(googleOAuthConnections.revokedAt)
      )
    )
    .limit(1);

  return connection || null;
}

/**
 * Revoke (soft delete) a Google OAuth connection
 */
export async function revokeGoogleConnection(
  connectionId: string
): Promise<{ success: boolean; error?: string }> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return { success: false, error: 'Unauthorized' };
  }

  try {
    // Verify ownership
    const [connection] = await listsDb
      .select({ id: googleOAuthConnections.id })
      .from(googleOAuthConnections)
      .where(
        and(
          eq(googleOAuthConnections.id, connectionId),
          eq(googleOAuthConnections.userId, session.user.id)
        )
      )
      .limit(1);

    if (!connection) {
      return { success: false, error: 'Connection not found' };
    }

    // Soft delete by setting revokedAt
    await listsDb
      .update(googleOAuthConnections)
      .set({
        revokedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(googleOAuthConnections.id, connectionId));

    revalidatePath('/settings/connections');

    return { success: true };
  } catch (error) {
    console.error('Failed to revoke Google connection:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Check if user has any active Google OAuth connections
 */
export async function hasGoogleConnection(): Promise<boolean> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return false;
  }

  const [connection] = await listsDb
    .select({ id: googleOAuthConnections.id })
    .from(googleOAuthConnections)
    .where(
      and(
        eq(googleOAuthConnections.userId, session.user.id),
        isNull(googleOAuthConnections.revokedAt)
      )
    )
    .limit(1);

  return !!connection;
}
