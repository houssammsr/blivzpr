import { cache } from 'react';
import { eq, desc, and } from 'drizzle-orm';
import { listsDb } from '@/db/lists-drizzle';
import { lists, listColumns, listRows } from '@/db/schema';
import { requireUser } from '../user/require-user';

export interface ListWithColumns {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  columns: {
    id: string;
    name: string;
    key: string;
    type: string;
    order: number;
    config: any;
    columnKind: string;
    // AI column fields for rerun feature
    aiPrompt: string | null;
    aiModel: string | null;
    aiReferencedColumns: any; // JSONB returns unknown, typed as any
    aiConfig: any; // JSONB returns unknown, typed as any
  }[];
}

export interface ListWithData extends ListWithColumns {
  rows: {
    id: string;
    data: Record<string, any>;
    createdAt: Date;
  }[];
}

/**
 * Get all lists for the current user
 */
export const getUserLists = cache(async (): Promise<ListWithColumns[]> => {
  const user = await requireUser();

  const userLists = await listsDb
    .select({
      id: lists.id,
      name: lists.name,
      createdAt: lists.createdAt,
      updatedAt: lists.updatedAt,
    })
    .from(lists)
    .where(eq(lists.userId, user.id))
    .orderBy(desc(lists.createdAt));

  // Get columns for each list (including AI config for type consistency)
  const listsWithColumns = await Promise.all(
    userLists.map(async list => {
      const columns = await listsDb
        .select({
          id: listColumns.id,
          name: listColumns.name,
          key: listColumns.key,
          type: listColumns.type,
          order: listColumns.order,
          config: listColumns.config,
          columnKind: listColumns.columnKind,
          // AI column fields for rerun feature
          aiPrompt: listColumns.aiPrompt,
          aiModel: listColumns.aiModel,
          aiReferencedColumns: listColumns.aiReferencedColumns,
          aiConfig: listColumns.aiConfig,
        })
        .from(listColumns)
        .where(eq(listColumns.listId, list.id))
        .orderBy(listColumns.order);

      return {
        ...list,
        columns,
      };
    }),
  );

  return listsWithColumns;
});

/**
 * Get a specific list by ID with its data for the current user
 */
export const getListById = cache(async (listId: string): Promise<ListWithData | null> => {
  const user = await requireUser();

  // First, get the list and verify ownership
  const list = await listsDb
    .select({
      id: lists.id,
      name: lists.name,
      createdAt: lists.createdAt,
      updatedAt: lists.updatedAt,
    })
    .from(lists)
    .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
    .limit(1);

  if (list.length === 0) {
    return null;
  }

  const listData = list[0];

  // Get columns for the list (including AI config for rerun feature)
  const columns = await listsDb
    .select({
      id: listColumns.id,
      name: listColumns.name,
      key: listColumns.key,
      type: listColumns.type,
      order: listColumns.order,
      config: listColumns.config,
      columnKind: listColumns.columnKind,
      // AI column fields for rerun feature
      aiPrompt: listColumns.aiPrompt,
      aiModel: listColumns.aiModel,
      aiReferencedColumns: listColumns.aiReferencedColumns,
      aiConfig: listColumns.aiConfig,
    })
    .from(listColumns)
    .where(eq(listColumns.listId, listId))
    .orderBy(listColumns.order);

  // Get rows for the list
  const rows = await listsDb
    .select({
      id: listRows.id,
      data: listRows.data,
      createdAt: listRows.createdAt,
    })
    .from(listRows)
    .where(eq(listRows.listId, listId))
    .orderBy(listRows.createdAt);

  return {
    ...listData,
    columns,
    rows: rows.map(row => ({
      ...row,
      data: row.data as Record<string, any>,
    })),
  };
});
