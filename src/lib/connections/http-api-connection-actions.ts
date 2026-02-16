'use server';

import { revalidatePath } from 'next/cache';

import { listsDb } from '@/db/lists-drizzle';
import { httpApiConnections } from '@/db/schema';
import { requireUser } from '@/app/data/user/require-user';
import { encrypt } from '@/lib/encryption';
import { and, eq } from 'drizzle-orm';

export type HttpApiConnectionAuthType = 'bearer' | 'api_key_header' | 'api_key_query' | 'basic' | 'none';

export type HttpApiConnectionPublic = {
  id: string;
  name: string;
  allowedHosts: string[];
  authType: HttpApiConnectionAuthType;
  authHeaderName: string | null;
  authQueryParamName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateHttpApiConnectionInput = {
  name: string;
  allowedHosts?: string[];
  authType: HttpApiConnectionAuthType;
  authHeaderName?: string | null;
  authQueryParamName?: string | null;
  secret?: string | null;
};

export type UpdateHttpApiConnectionInput = {
  id: string;
  name: string;
  allowedHosts?: string[];
  authType: HttpApiConnectionAuthType;
  authHeaderName?: string | null;
  authQueryParamName?: string | null;
  secret?: string | null;
  rotateSecret?: boolean;
};

function normalizeAllowedHosts(allowedHosts: string[]): string[] {
  const cleaned = (allowedHosts || [])
    .map(h => h.trim())
    .filter(Boolean);

  const unique = Array.from(new Set(cleaned));

  for (const host of unique) {
    if (host.includes('://')) {
      throw new Error('Allowed hosts must not include a URL scheme (e.g., https://)');
    }
    if (host.includes('/') || host.includes('?') || host.includes('#')) {
      throw new Error('Allowed hosts must not include paths, queries, or fragments');
    }
    if (host.includes(' ')) {
      throw new Error('Allowed hosts must not include spaces');
    }
  }

  return unique;
}

function toPublic(row: typeof httpApiConnections.$inferSelect): HttpApiConnectionPublic {
  return {
    id: row.id,
    name: row.name,
    allowedHosts: (row.allowedHosts as unknown as string[]) || [],
    authType: row.authType as HttpApiConnectionAuthType,
    authHeaderName: row.authHeaderName ?? null,
    authQueryParamName: row.authQueryParamName ?? null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function listHttpApiConnections(): Promise<{ success: true; connections: HttpApiConnectionPublic[] } | { success: false; error: string }> {
  try {
    const user = await requireUser();

    const rows = await listsDb
      .select({
        id: httpApiConnections.id,
        name: httpApiConnections.name,
        allowedHosts: httpApiConnections.allowedHosts,
        authType: httpApiConnections.authType,
        authHeaderName: httpApiConnections.authHeaderName,
        authQueryParamName: httpApiConnections.authQueryParamName,
        createdAt: httpApiConnections.createdAt,
        updatedAt: httpApiConnections.updatedAt,
      })
      .from(httpApiConnections)
      .where(eq(httpApiConnections.userId, user.id));

    return {
      success: true,
      connections: rows.map(r => ({
        id: r.id,
        name: r.name,
        allowedHosts: (r.allowedHosts as unknown as string[]) || [],
        authType: r.authType as HttpApiConnectionAuthType,
        authHeaderName: r.authHeaderName ?? null,
        authQueryParamName: r.authQueryParamName ?? null,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
      })),
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to list connections' };
  }
}

export async function getHttpApiConnection(connectionId: string): Promise<{ success: true; connection: HttpApiConnectionPublic | null } | { success: false; error: string }> {
  try {
    const user = await requireUser();

    const [row] = await listsDb
      .select({
        id: httpApiConnections.id,
        name: httpApiConnections.name,
        allowedHosts: httpApiConnections.allowedHosts,
        authType: httpApiConnections.authType,
        authHeaderName: httpApiConnections.authHeaderName,
        authQueryParamName: httpApiConnections.authQueryParamName,
        createdAt: httpApiConnections.createdAt,
        updatedAt: httpApiConnections.updatedAt,
      })
      .from(httpApiConnections)
      .where(and(eq(httpApiConnections.userId, user.id), eq(httpApiConnections.id, connectionId)))
      .limit(1);

    if (!row) {
      return { success: true, connection: null };
    }

    return {
      success: true,
      connection: {
        id: row.id,
        name: row.name,
        allowedHosts: (row.allowedHosts as unknown as string[]) || [],
        authType: row.authType as HttpApiConnectionAuthType,
        authHeaderName: row.authHeaderName ?? null,
        authQueryParamName: row.authQueryParamName ?? null,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
      },
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to get connection' };
  }
}

export async function createHttpApiConnection(input: CreateHttpApiConnectionInput): Promise<{ success: true; connection: HttpApiConnectionPublic } | { success: false; error: string }> {
  try {
    const user = await requireUser();

    const name = input.name?.trim();
    if (!name) throw new Error('Connection name is required');

    const allowedHosts = normalizeAllowedHosts(input.allowedHosts || []);

    const authType = input.authType;

    const authHeaderName = (input.authHeaderName ?? null)?.trim() || null;
    const authQueryParamName = (input.authQueryParamName ?? null)?.trim() || null;

    if (authType === 'api_key_header' && !authHeaderName) {
      throw new Error('Header name is required for API Key (Header) auth');
    }

    if (authType === 'api_key_query' && !authQueryParamName) {
      throw new Error('Query param name is required for API Key (Query) auth');
    }

    const secret = input.secret?.trim() || null;

    let encryptedSecret: string | null = null;
    let iv: string | null = null;
    let tag: string | null = null;

    if (authType !== 'none') {
      if (!secret) {
        throw new Error('Secret is required for this auth type');
      }

      const enc = encrypt(secret);
      encryptedSecret = enc.encryptedData;
      iv = enc.iv;
      tag = enc.tag;
    }

    const [row] = await listsDb
      .insert(httpApiConnections)
      .values({
        userId: user.id,
        name,
        allowedHosts,
        authType,
        authHeaderName,
        authQueryParamName,
        encryptedSecret,
        iv,
        tag,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    revalidatePath('/settings/connections');

    return { success: true, connection: toPublic(row) };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to create connection' };
  }
}

export async function updateHttpApiConnection(input: UpdateHttpApiConnectionInput): Promise<{ success: true; connection: HttpApiConnectionPublic } | { success: false; error: string }> {
  try {
    const user = await requireUser();

    const name = input.name?.trim();
    if (!name) throw new Error('Connection name is required');

    const allowedHosts = normalizeAllowedHosts(input.allowedHosts || []);

    const authType = input.authType;

    const authHeaderName = (input.authHeaderName ?? null)?.trim() || null;
    const authQueryParamName = (input.authQueryParamName ?? null)?.trim() || null;

    if (authType === 'api_key_header' && !authHeaderName) {
      throw new Error('Header name is required for API Key (Header) auth');
    }

    if (authType === 'api_key_query' && !authQueryParamName) {
      throw new Error('Query param name is required for API Key (Query) auth');
    }

    const [existing] = await listsDb
      .select()
      .from(httpApiConnections)
      .where(and(eq(httpApiConnections.userId, user.id), eq(httpApiConnections.id, input.id)))
      .limit(1);

    if (!existing) throw new Error('Connection not found');

    let encryptedSecret: string | null | undefined = undefined;
    let iv: string | null | undefined = undefined;
    let tag: string | null | undefined = undefined;

    const shouldRotate = Boolean(input.rotateSecret);

    if (authType === 'none') {
      encryptedSecret = null;
      iv = null;
      tag = null;
    } else if (shouldRotate) {
      const secret = input.secret?.trim() || null;
      if (!secret) throw new Error('Secret is required to rotate credentials');
      const enc = encrypt(secret);
      encryptedSecret = enc.encryptedData;
      iv = enc.iv;
      tag = enc.tag;
    }

    const [row] = await listsDb
      .update(httpApiConnections)
      .set({
        name,
        allowedHosts,
        authType,
        authHeaderName,
        authQueryParamName,
        ...(encryptedSecret !== undefined ? { encryptedSecret } : {}),
        ...(iv !== undefined ? { iv } : {}),
        ...(tag !== undefined ? { tag } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(httpApiConnections.userId, user.id), eq(httpApiConnections.id, input.id)))
      .returning();

    revalidatePath('/settings/connections');
    revalidatePath(`/settings/connections/${input.id}`);

    return { success: true, connection: toPublic(row) };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to update connection' };
  }
}

export async function deleteHttpApiConnection(connectionId: string): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const user = await requireUser();

    await listsDb
      .delete(httpApiConnections)
      .where(and(eq(httpApiConnections.userId, user.id), eq(httpApiConnections.id, connectionId)));

    revalidatePath('/settings/connections');

    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Failed to delete connection' };
  }
}
