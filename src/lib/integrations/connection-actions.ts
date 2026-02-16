'use server';

import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';

import { listsDb } from '@/db/lists-drizzle';
import { integrationConnections } from '@/db/schema';
import { requireUser } from '@/app/data/user/require-user';
import { encrypt } from '@/lib/encryption';
import { getProvider } from './registry';

// ============================================================================
// Types
// ============================================================================

export type IntegrationConnectionPublic = {
  id: string;
  providerKey: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export type CreateIntegrationConnectionInput = {
  providerKey: string;
  name: string;
  apiKey: string;
};

export type UpdateIntegrationConnectionInput = {
  id: string;
  name: string;
  apiKey?: string; // Only provided when rotating
  rotateSecret?: boolean;
};

// ============================================================================
// Helper Functions
// ============================================================================

function toPublic(row: typeof integrationConnections.$inferSelect): IntegrationConnectionPublic {
  return {
    id: row.id,
    providerKey: row.providerKey,
    name: row.name,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

// ============================================================================
// Server Actions
// ============================================================================

/**
 * List all integration connections for the current user
 */
export async function listIntegrationConnections(): Promise<
  | { success: true; connections: IntegrationConnectionPublic[] }
  | { success: false; error: string }
> {
  try {
    const user = await requireUser();

    const rows = await listsDb
      .select({
        id: integrationConnections.id,
        providerKey: integrationConnections.providerKey,
        name: integrationConnections.name,
        createdAt: integrationConnections.createdAt,
        updatedAt: integrationConnections.updatedAt,
      })
      .from(integrationConnections)
      .where(eq(integrationConnections.userId, user.id));

    return {
      success: true,
      connections: rows.map(r => ({
        id: r.id,
        providerKey: r.providerKey,
        name: r.name,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
      })),
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to list connections' };
  }
}

/**
 * List integration connections for a specific provider
 */
export async function listIntegrationConnectionsByProvider(
  providerKey: string
): Promise<
  | { success: true; connections: IntegrationConnectionPublic[] }
  | { success: false; error: string }
> {
  try {
    const user = await requireUser();

    const rows = await listsDb
      .select({
        id: integrationConnections.id,
        providerKey: integrationConnections.providerKey,
        name: integrationConnections.name,
        createdAt: integrationConnections.createdAt,
        updatedAt: integrationConnections.updatedAt,
      })
      .from(integrationConnections)
      .where(
        and(
          eq(integrationConnections.userId, user.id),
          eq(integrationConnections.providerKey, providerKey)
        )
      );

    return {
      success: true,
      connections: rows.map(r => ({
        id: r.id,
        providerKey: r.providerKey,
        name: r.name,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
      })),
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to list connections' };
  }
}

/**
 * Get a single integration connection by ID
 */
export async function getIntegrationConnection(
  connectionId: string
): Promise<
  | { success: true; connection: IntegrationConnectionPublic | null }
  | { success: false; error: string }
> {
  try {
    const user = await requireUser();

    const [row] = await listsDb
      .select({
        id: integrationConnections.id,
        providerKey: integrationConnections.providerKey,
        name: integrationConnections.name,
        createdAt: integrationConnections.createdAt,
        updatedAt: integrationConnections.updatedAt,
      })
      .from(integrationConnections)
      .where(
        and(
          eq(integrationConnections.userId, user.id),
          eq(integrationConnections.id, connectionId)
        )
      )
      .limit(1);

    if (!row) {
      return { success: true, connection: null };
    }

    return {
      success: true,
      connection: {
        id: row.id,
        providerKey: row.providerKey,
        name: row.name,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
      },
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to get connection' };
  }
}

/**
 * Create a new integration connection
 */
export async function createIntegrationConnection(
  input: CreateIntegrationConnectionInput
): Promise<
  | { success: true; connection: IntegrationConnectionPublic }
  | { success: false; error: string }
> {
  try {
    const user = await requireUser();

    // Validate provider exists
    const provider = getProvider(input.providerKey);
    if (!provider) {
      throw new Error(`Unknown provider: ${input.providerKey}`);
    }

    const name = input.name?.trim();
    if (!name) {
      throw new Error('Connection name is required');
    }

    const apiKey = input.apiKey?.trim();
    if (!apiKey) {
      throw new Error('API key is required');
    }

    // Encrypt the API key
    const enc = encrypt(apiKey);

    const [row] = await listsDb
      .insert(integrationConnections)
      .values({
        userId: user.id,
        providerKey: input.providerKey,
        name,
        encryptedSecret: enc.encryptedData,
        iv: enc.iv,
        tag: enc.tag,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    revalidatePath('/settings/integrations');

    return { success: true, connection: toPublic(row) };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to create connection' };
  }
}

/**
 * Update an existing integration connection
 */
export async function updateIntegrationConnection(
  input: UpdateIntegrationConnectionInput
): Promise<
  | { success: true; connection: IntegrationConnectionPublic }
  | { success: false; error: string }
> {
  try {
    const user = await requireUser();

    const name = input.name?.trim();
    if (!name) {
      throw new Error('Connection name is required');
    }

    // Check connection exists and belongs to user
    const [existing] = await listsDb
      .select()
      .from(integrationConnections)
      .where(
        and(
          eq(integrationConnections.userId, user.id),
          eq(integrationConnections.id, input.id)
        )
      )
      .limit(1);

    if (!existing) {
      throw new Error('Connection not found');
    }

    // Prepare update values
    let encryptedSecret: string | undefined;
    let iv: string | undefined;
    let tag: string | undefined;

    if (input.rotateSecret && input.apiKey) {
      const apiKey = input.apiKey.trim();
      if (!apiKey) {
        throw new Error('API key is required to rotate credentials');
      }
      const enc = encrypt(apiKey);
      encryptedSecret = enc.encryptedData;
      iv = enc.iv;
      tag = enc.tag;
    }

    const [row] = await listsDb
      .update(integrationConnections)
      .set({
        name,
        ...(encryptedSecret !== undefined ? { encryptedSecret } : {}),
        ...(iv !== undefined ? { iv } : {}),
        ...(tag !== undefined ? { tag } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(integrationConnections.userId, user.id),
          eq(integrationConnections.id, input.id)
        )
      )
      .returning();

    revalidatePath('/settings/integrations');
    revalidatePath(`/settings/integrations/${input.id}`);

    return { success: true, connection: toPublic(row) };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to update connection' };
  }
}

/**
 * Delete an integration connection
 */
export async function deleteIntegrationConnection(
  connectionId: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const user = await requireUser();

    await listsDb
      .delete(integrationConnections)
      .where(
        and(
          eq(integrationConnections.userId, user.id),
          eq(integrationConnections.id, connectionId)
        )
      );

    revalidatePath('/settings/integrations');

    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to delete connection' };
  }
}
