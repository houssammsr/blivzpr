'use server';

import { listsDb } from '@/db/lists-drizzle';
import { listColumns, listRows } from '@/db/schema';
import { and, eq, desc } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

export type ExtractFieldResult = {
  success: boolean;
  error?: string;
  columnId?: string;
};

export type UpdateColumnOrderResult = {
  success: boolean;
  error?: string;
};

export async function updateColumnOrder(
  listId: string,
  columnState: Array<{ colId: string; sort: number }>,
): Promise<UpdateColumnOrderResult> {
  try {
    // Update the order for each column in the database
    for (const column of columnState) {
      // Skip the row number column (it doesn't exist in the database)
      if (column.colId === 'ag-Grid-AutoColumn') continue;

      await listsDb
        .update(listColumns)
        .set({ order: column.sort })
        .where(and(eq(listColumns.listId, listId), eq(listColumns.key, column.colId)));
    }

    return { success: true };
  } catch (error) {
    console.error('Error updating column order:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}

export type CreateColumnResult = {
  success: boolean;
  error?: string;
  columnId?: string;
};

export async function createBasicColumn(
  listId: string,
  columnName: string,
  columnType: 'string' | 'jsonb',
): Promise<CreateColumnResult> {
  try {
    // Generate a unique key for the new column
    const baseKey = columnName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');

    // Check if column key already exists
    const existingColumns = await listsDb
      .select({ key: listColumns.key })
      .from(listColumns)
      .where(eq(listColumns.listId, listId));

    const existingKeys = existingColumns.map(col => col.key);
    let columnKey = baseKey;
    let counter = 1;

    while (existingKeys.includes(columnKey)) {
      columnKey = `${baseKey}_${counter}`;
      counter++;
    }

    // Get the highest order number for column ordering
    const maxOrderResult = await listsDb
      .select({ maxOrder: listColumns.order })
      .from(listColumns)
      .where(eq(listColumns.listId, listId))
      .orderBy(desc(listColumns.order))
      .limit(1);

    const nextOrder = (maxOrderResult[0]?.maxOrder ?? 0) + 1;

    // Create the new column
    const [newColumn] = await listsDb
      .insert(listColumns)
      .values({
        listId,
        name: columnName,
        key: columnKey,
        type: columnType,
        order: nextOrder,
        config: null,
      })
      .returning({ id: listColumns.id });

    // Update all existing rows to include the new empty column
    const allRows = await listsDb
      .select({ id: listRows.id, data: listRows.data })
      .from(listRows)
      .where(eq(listRows.listId, listId));

    for (const row of allRows) {
      const rowData = row.data as Record<string, any>;
      const defaultValue = columnType === 'jsonb' ? {} : '';

      // Update the row with the new empty column
      const updatedData = {
        ...rowData,
        [columnKey]: defaultValue,
      };

      await listsDb
        .update(listRows)
        .set({
          data: updatedData,
        })
        .where(eq(listRows.id, row.id));
    }

    // Revalidate the list page to show the new column
    revalidatePath(`/lists/${listId}`);

    return {
      success: true,
      columnId: newColumn.id,
    };
  } catch (error) {
    console.error('Error creating basic column:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}

export async function extractFieldToColumn(
  listId: string,
  fieldPath: string,
  fieldName: string,
  sourceColumnKey: string,
): Promise<ExtractFieldResult> {
  try {
    // Generate a unique key for the new column
    const baseKey = fieldName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');

    // Check if column key already exists
    const existingColumns = await listsDb
      .select({ key: listColumns.key })
      .from(listColumns)
      .where(eq(listColumns.listId, listId));

    const existingKeys = existingColumns.map(col => col.key);
    let columnKey = baseKey;
    let counter = 1;

    while (existingKeys.includes(columnKey)) {
      columnKey = `${baseKey}_${counter}`;
      counter++;
    }

    // Get the highest order number for column ordering
    const maxOrderResult = await listsDb
      .select({ maxOrder: listColumns.order })
      .from(listColumns)
      .where(eq(listColumns.listId, listId))
      .orderBy(desc(listColumns.order))
      .limit(1);

    const nextOrder = (maxOrderResult[0]?.maxOrder ?? 0) + 1;

    // Get sample data to determine column type
    const sampleRows = await listsDb
      .select({ data: listRows.data })
      .from(listRows)
      .where(eq(listRows.listId, listId))
      .limit(5);

    let columnType: 'string' | 'jsonb' = 'string';

    // Analyze sample data to determine type
    for (const row of sampleRows) {
      const rowData = row.data as Record<string, any>;
      const sourceData = rowData[sourceColumnKey];
      if (sourceData && typeof sourceData === 'object') {
        const extractedValue = extractValueFromPath(sourceData, fieldPath);
        if (extractedValue !== null && typeof extractedValue === 'object') {
          columnType = 'jsonb';
          break;
        }
      }
    }

    // Create the new column
    const [newColumn] = await listsDb
      .insert(listColumns)
      .values({
        listId,
        name: fieldName,
        key: columnKey,
        type: columnType,
        order: nextOrder,
        config: {
          extractedFrom: sourceColumnKey,
          fieldPath: fieldPath,
        },
      })
      .returning({ id: listColumns.id });

    // Update all existing rows to include the extracted field
    const allRows = await listsDb
      .select({ id: listRows.id, data: listRows.data })
      .from(listRows)
      .where(eq(listRows.listId, listId));

    for (const row of allRows) {
      const rowData = row.data as Record<string, any>;
      const sourceData = rowData[sourceColumnKey];
      let extractedValue = null;

      if (sourceData && typeof sourceData === 'object') {
        extractedValue = extractValueFromPath(sourceData, fieldPath);
      }

      // Update the row with the extracted value
      const updatedData = {
        ...rowData,
        [columnKey]: extractedValue,
      };

      await listsDb
        .update(listRows)
        .set({
          data: updatedData,
        })
        .where(eq(listRows.id, row.id));
    }

    // Revalidate the list page to show the new column
    revalidatePath(`/lists/${listId}`);

    return {
      success: true,
      columnId: newColumn.id,
    };
  } catch (error) {
    console.error('Error extracting field to column:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}

// Helper function to extract value from nested object using dot notation path
function extractValueFromPath(obj: any, path: string): any {
  if (!obj || typeof obj !== 'object') return null;

  const keys = path.split('.');
  let current = obj;

  for (const key of keys) {
    if (current === null || current === undefined) return null;

    // Handle array indices
    if (Array.isArray(current)) {
      const index = parseInt(key, 10);
      if (isNaN(index) || index < 0 || index >= current.length) return null;
      current = current[index];
    } else if (typeof current === 'object') {
      current = current[key];
    } else {
      return null;
    }
  }

  return current;
}
