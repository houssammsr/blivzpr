import { cache } from 'react';
import 'server-only';

import { listsDb } from '@/db/lists-drizzle';
import { httpApiConnections } from '@/db/schema';
import { requireUser } from '../user/require-user';
import { eq, and, desc } from 'drizzle-orm';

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

export const listUserHttpApiConnections = cache(async (): Promise<HttpApiConnectionPublic[]> => {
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
    .where(eq(httpApiConnections.userId, user.id))
    .orderBy(desc(httpApiConnections.updatedAt));

  return rows.map(r => ({
    id: r.id,
    name: r.name,
    allowedHosts: (r.allowedHosts as unknown as string[]) || [],
    authType: r.authType as HttpApiConnectionAuthType,
    authHeaderName: r.authHeaderName ?? null,
    authQueryParamName: r.authQueryParamName ?? null,
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
  }));
});

export const getUserHttpApiConnection = cache(async (connectionId: string): Promise<HttpApiConnectionPublic | null> => {
  const user = await requireUser();

  const [row] = await listsDb
    .select()
    .from(httpApiConnections)
    .where(and(eq(httpApiConnections.userId, user.id), eq(httpApiConnections.id, connectionId)))
    .limit(1);

  if (!row) return null;
  return toPublic(row);
});
