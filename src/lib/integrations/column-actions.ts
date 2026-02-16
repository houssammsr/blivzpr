'use server';

import { revalidatePath } from 'next/cache';
import { eq, and, like } from 'drizzle-orm';

import { listsDb } from '@/db/lists-drizzle';
import { listColumns } from '@/db/schema';
import { requireUser } from '@/app/data/user/require-user';
import { getIntegration } from './registry';
import type { ColumnMapping } from '@/components/data-grid/integrations/column-mapping-select';

// ============================================================================
// Types
// ============================================================================

export type IntegrationInputMapping = {
  columnKey: string;
  columnName: string;
  path?: string;
};

export type IntegrationColumnConfig = {
  integrationKey: string;
  connectionId: string;
  inputMappings: Record<string, IntegrationInputMapping>;
  createdAt: string;
  createdBy: string;
};

type CreateIntegrationColumnResult =
  | { success: true; column: typeof listColumns.$inferSelect }
  | { success: false; error: string };

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Generate a unique key for a column based on the column name
 * Follows pattern: domain, domain1, domain2, etc.
 */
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

// ============================================================================
// Server Actions
// ============================================================================

/**
 * Create a new integration column
 */
export async function createIntegrationColumn(
  listId: string,
  columnName: string,
  integrationKey: string,
  connectionId: string,
  inputMappings: Record<string, ColumnMapping>,
  conditionalFormula?: string,
  conditionalEnabled?: boolean
): Promise<CreateIntegrationColumnResult> {
  try {
    const user = await requireUser();

    // Validate integration exists
    const integration = getIntegration(integrationKey);
    if (!integration) {
      throw new Error(`Unknown integration: ${integrationKey}`);
    }

    // Validate required inputs are mapped
    const missingRequired = integration.inputs
      .filter(input => input.required)
      .filter(input => !inputMappings[input.key]);

    if (missingRequired.length > 0) {
      throw new Error(
        `Missing required inputs: ${missingRequired.map(i => i.label).join(', ')}`
      );
    }

    // Generate unique column key
    const columnKey = await generateUniqueColumnKey(listId, columnName);

    // Get next column order
    const existingColumns = await listsDb
      .select({ order: listColumns.order })
      .from(listColumns)
      .where(eq(listColumns.listId, listId))
      .orderBy(listColumns.order);

    const nextOrder =
      existingColumns.length > 0
        ? Math.max(...existingColumns.map(c => c.order)) + 1
        : 0;

    // Extract referenced columns from input mappings
    const referencedColumns = Object.values(inputMappings)
      .filter(Boolean)
      .map(mapping => mapping.columnKey);

    // Build aiConfig
    const aiConfig: IntegrationColumnConfig = {
      integrationKey,
      connectionId,
      inputMappings: Object.fromEntries(
        Object.entries(inputMappings)
          .filter(([, v]) => v != null)
          .map(([k, v]) => [
            k,
            {
              columnKey: v.columnKey,
              columnName: v.columnName,
              path: v.path,
            },
          ])
      ),
      createdAt: new Date().toISOString(),
      createdBy: user.id,
    };

    // Insert column
    const [newColumn] = await listsDb
      .insert(listColumns)
      .values({
        listId,
        name: columnName,
        key: columnKey,
        type: 'jsonb', // Store full response as jsonb
        order: nextOrder,
        columnKind: 'integration',
        aiPrompt: integrationKey, // Store integration key as reference
        aiReferencedColumns: referencedColumns,
        aiModel: 'integration',
        aiConfig,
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
    console.error('Error creating integration column:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create column',
    };
  }
}
