'use server';

import { listsDb } from '@/db/lists-drizzle';
import { listRows } from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

export type EnrichedCell = {
  rowId: string;
  columnKey: string;
  value: any;
  sources?: Array<{ title: string; url: string }>;
};

/**
 * Fetch enriched cell data from the database after SSE update
 */
export async function fetchEnrichedCells(
  listId: string,
  updatedCells: Array<{ rowId: string; columnKey: string }>
): Promise<EnrichedCell[]> {
  try {
    // Get unique row IDs
    const rowIds = [...new Set(updatedCells.map(cell => cell.rowId))];
    
    // Fetch rows from database
    const rows = await listsDb
      .select({
        id: listRows.id,
        data: listRows.data,
      })
      .from(listRows)
      .where(
        inArray(listRows.id, rowIds)
      );

    // Extract enriched values for requested cells
    const enrichedCells: EnrichedCell[] = [];
    
    for (const cell of updatedCells) {
      const row = rows.find(r => r.id === cell.rowId);
      if (row && row.data && typeof row.data === 'object') {
        const cellData = (row.data as any)[cell.columnKey];
        
        // Check if it's an enriched structure with value and sources
        if (cellData && typeof cellData === 'object' && 'value' in cellData) {
          enrichedCells.push({
            rowId: cell.rowId,
            columnKey: cell.columnKey,
            value: cellData.value,
            sources: cellData.sources || [],
          });
        } else {
          // Regular value
          enrichedCells.push({
            rowId: cell.rowId,
            columnKey: cell.columnKey,
            value: cellData,
          });
        }
      }
    }

    // Revalidate the list page to trigger a refresh
    revalidatePath(`/lists/${listId}`);
    
    return enrichedCells;
  } catch (error) {
    console.error('Error fetching enriched cells:', error);
    throw new Error('Failed to fetch enriched cell data');
  }
}

/**
 * Get list data with enriched values
 */
export async function getEnrichedListData(listId: string) {
  try {
    const rows = await listsDb
      .select({
        id: listRows.id,
        data: listRows.data,
        createdAt: listRows.createdAt,
      })
      .from(listRows)
      .where(eq(listRows.listId, listId))
      .orderBy(listRows.createdAt);

    // Transform data to extract enriched values
    const transformedRows = rows.map(row => {
      const data = row.data as Record<string, any>;
      const transformedData: Record<string, any> = {};
      
      // Process each field
      for (const [key, value] of Object.entries(data)) {
        // Check if it's an enriched structure
        if (value && typeof value === 'object' && 'value' in value && !Array.isArray(value)) {
          transformedData[key] = value.value;
          // Store sources in a separate field if needed
          transformedData[`${key}_sources`] = value.sources || [];
        } else {
          transformedData[key] = value;
        }
      }
      
      return {
        id: row.id,
        data: transformedData,
        createdAt: row.createdAt,
      };
    });

    return transformedRows;
  } catch (error) {
    console.error('Error getting enriched list data:', error);
    throw new Error('Failed to get enriched list data');
  }
}
