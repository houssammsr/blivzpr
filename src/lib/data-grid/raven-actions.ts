'use server';

import { requireUser } from '@/app/data/user/require-user';
import { listsDb } from '@/db/lists-drizzle';
import { listColumns } from '@/db/schema';
import { eq, and, like } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

/**
 * Generate a unique key for a column based on the column name
 * Follows pattern: domain, domain1, domain2, etc.
 */
async function generateUniqueColumnKey(listId: string, baseName: string): Promise<string> {
  // Convert to snake_case and clean up
  let baseKey = baseName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '') // Remove special chars
    .replace(/\s+/g, '_') // Replace spaces with underscores
    .replace(/_+/g, '_') // Remove duplicate underscores
    .replace(/^_|_$/g, ''); // Remove leading/trailing underscores

  // Ensure key is not empty
  if (!baseKey) {
    baseKey = 'column';
  }

  // Check if base key exists
  const existingColumn = await listsDb
    .select({ key: listColumns.key })
    .from(listColumns)
    .where(and(
      eq(listColumns.listId, listId),
      eq(listColumns.key, baseKey)
    ))
    .limit(1);

  if (existingColumn.length === 0) {
    return baseKey;
  }

  // Find the next available number
  const similarKeys = await listsDb
    .select({ key: listColumns.key })
    .from(listColumns)
    .where(and(
      eq(listColumns.listId, listId),
      like(listColumns.key, `${baseKey}%`)
    ));

  const existingNumbers = similarKeys
    .map(col => {
      const match = col.key.match(new RegExp(`^${baseKey}(\\d*)$`));
      if (!match) return -1;
      return match[1] ? parseInt(match[1], 10) : 0;
    })
    .filter(num => num >= 0)
    .sort((a, b) => a - b);

  // Find the first gap or next number
  let nextNumber = 1;
  for (const num of existingNumbers) {
    if (num === 0) continue; // Base name is taken
    if (num === nextNumber) {
      nextNumber++;
    } else {
      break;
    }
  }

  return `${baseKey}${nextNumber}`;
}

type CreateRavenColumnResult = 
  | { success: true; column: typeof listColumns.$inferSelect }
  | { success: false; error: string };

/**
 * Create a new Raven research column
 */
export async function createRavenColumn(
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
): Promise<CreateRavenColumnResult> {
  try {
    const user = await requireUser();

    // Generate unique column key
    const columnKey = await generateUniqueColumnKey(listId, columnName);

    // Get the next order for the new column
    const existingColumns = await listsDb
      .select({ order: listColumns.order })
      .from(listColumns)
      .where(eq(listColumns.listId, listId))
      .orderBy(listColumns.order);

    const nextOrder = existingColumns.length > 0 
      ? Math.max(...existingColumns.map(c => c.order)) + 1 
      : 0;

    // Create the column with raven kind
    const [newColumn] = await listsDb
      .insert(listColumns)
      .values({
        listId,
        name: columnName,
        key: columnKey,
        type: 'jsonb', // JSONB for storing enriched data with sources
        order: nextOrder,
        columnKind: 'raven',
        aiPrompt: prompt,
        aiReferencedColumns: referencedColumns,
        aiModel: 'gemini', // Default model for research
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

    // Revalidate the list page
    revalidatePath(`/lists/${listId}`);

    return {
      success: true,
      column: newColumn,
    };
  } catch (error) {
    console.error('Error creating raven column:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create column',
    };
  }
}

/**
 * Get existing column keys for a list (used for validation)
 */
export async function getExistingColumnKeys(listId: string) {
  try {
    await requireUser();

    const columns = await listsDb
      .select({
        key: listColumns.key,
        name: listColumns.name,
      })
      .from(listColumns)
      .where(eq(listColumns.listId, listId));

    return {
      success: true,
      columns,
    };
  } catch (error) {
    console.error('Error fetching column keys:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch columns',
    };
  }
}
