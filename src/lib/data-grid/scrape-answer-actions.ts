'use server';

import { requireUser } from '@/app/data/user/require-user';
import { listsDb } from '@/db/lists-drizzle';
import { listColumns } from '@/db/schema';
import { eq, and, like } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

async function generateUniqueColumnKey(listId: string, baseName: string): Promise<string> {
  let baseKey = baseName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  if (!baseKey) {
    baseKey = 'column';
  }

  const existingColumn = await listsDb
    .select({ key: listColumns.key })
    .from(listColumns)
    .where(and(eq(listColumns.listId, listId), eq(listColumns.key, baseKey)))
    .limit(1);

  if (existingColumn.length === 0) {
    return baseKey;
  }

  const similarKeys = await listsDb
    .select({ key: listColumns.key })
    .from(listColumns)
    .where(and(eq(listColumns.listId, listId), like(listColumns.key, `${baseKey}%`)));

  const existingNumbers = similarKeys
    .map(col => {
      const match = col.key.match(new RegExp(`^${baseKey}(\\d*)$`));
      if (!match) return -1;
      return match[1] ? parseInt(match[1], 10) : 0;
    })
    .filter(num => num >= 0)
    .sort((a, b) => a - b);

  let nextNumber = 1;
  for (const num of existingNumbers) {
    if (num === 0) continue;
    if (num === nextNumber) {
      nextNumber++;
    } else {
      break;
    }
  }

  return `${baseKey}${nextNumber}`;
}

type CreateScrapeAnswerColumnResult =
  | { success: true; column: typeof listColumns.$inferSelect }
  | { success: false; error: string };

export async function createScrapeAnswerColumn(
  listId: string,
  columnName: string,
  prompt: string,
  referencedColumns: string[],
  conditionalFormula?: string,
  conditionalEnabled?: boolean,
  llmConfig?: {
    provider: string;
    defaultModel: string;
    fastModel: string;
    reasoningModel: string;
    useBYOK: boolean;
  }
): Promise<CreateScrapeAnswerColumnResult> {
  try {
    const user = await requireUser();

    const columnKey = await generateUniqueColumnKey(listId, columnName);

    const existingColumns = await listsDb
      .select({ order: listColumns.order })
      .from(listColumns)
      .where(eq(listColumns.listId, listId))
      .orderBy(listColumns.order);

    const nextOrder = existingColumns.length > 0
      ? Math.max(...existingColumns.map(c => c.order)) + 1
      : 0;

    const [newColumn] = await listsDb
      .insert(listColumns)
      .values({
        listId,
        name: columnName,
        key: columnKey,
        type: 'string',
        order: nextOrder,
        columnKind: 'scrape',
        aiPrompt: prompt,
        aiReferencedColumns: referencedColumns,
        aiModel: 'crawl4ai',
        aiConfig: {
          createdAt: new Date().toISOString(),
          createdBy: user.id,
          ...(llmConfig && {
            llmProvider: llmConfig.provider,
            llmDefaultModel: llmConfig.defaultModel,
            llmFastModel: llmConfig.fastModel,
            llmReasoningModel: llmConfig.reasoningModel,
            useBYOK: llmConfig.useBYOK ?? false,
          }),
        },
        conditionalFormula: conditionalFormula || null,
        conditionalEnabled: conditionalEnabled || false,
      })
      .returning();

    revalidatePath(`/lists/${listId}`);

    return {
      success: true,
      column: newColumn,
    };
  } catch (error) {
    console.error('Error creating scrape answer column:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create column',
    };
  }
}
