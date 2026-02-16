'use server';

import { revalidatePath } from 'next/cache';
import { listsDb } from '@/db/lists-drizzle';
import { lists, listColumns, listRows } from '@/db/schema';
import { eq, and, sql, type SQL } from 'drizzle-orm';
import { requireUser } from '@/app/data/user/require-user';
import { getListById as getListWithData } from '@/app/data/lists/lists';
import { ListFormulaEngine } from './engine';
import { FormulaValidator } from './validation';
import { DependencyTracker } from './dependencies';
import { preparseHeadersToLetters } from './utils';
import type { FormulaValidationResult, CellUpdate } from './types';

/**
 * Optimized helper function for batch update with SQL optimization and parallel processing
 */
async function batchUpdateRowData(
  rows: Array<{ id: string; data: any }>,
  columnKey: string,
  calculatedValues: any[],
): Promise<void> {
  if (rows.length === 0) return;

  // Optimized batch sizing for parallel processing
  const OPTIMAL_BATCH_SIZE = 250; // Smaller batches for parallel execution
  const MAX_PARALLEL_BATCHES = 4; // Process 4 batches concurrently

  // Split into smaller batches for parallel processing
  const batches: Array<{ rows: typeof rows; values: any[] }> = [];
  for (let i = 0; i < rows.length; i += OPTIMAL_BATCH_SIZE) {
    const batchRows = rows.slice(i, i + OPTIMAL_BATCH_SIZE);
    const batchValues = calculatedValues.slice(i, i + OPTIMAL_BATCH_SIZE);
    batches.push({ rows: batchRows, values: batchValues });
  }

  // Process batches in parallel with controlled concurrency
  const processBatch = async (batch: (typeof batches)[0]) => {
    // Optimized SQL: Use VALUES clause instead of CASE statements
    const rowUpdates = batch.rows.map((row, index) => {
      const calculatedValue = batch.values[index];
      const updatedData = {
        ...row.data,
        [columnKey]: calculatedValue,
      };
      return {
        id: row.id,
        data: JSON.stringify(updatedData),
      };
    });

    // Build efficient SQL with VALUES clause (much faster than CASE)
    // Build the query using template literals for proper parameterization
    const valuesClause = rowUpdates.map(
      (_, i) => sql`(${rowUpdates[i].id}, ${rowUpdates[i].data}::jsonb)`,
    );

    const optimizedQuery = sql`
      UPDATE list_rows 
      SET data = v.data 
      FROM (VALUES ${sql.join(valuesClause, sql`, `)}) AS v(id, data) 
      WHERE list_rows.id = v.id
    `;

    await listsDb.execute(optimizedQuery);
  };

  // Execute batches in parallel with controlled concurrency
  const executeInParallel = async () => {
    const executing = new Set<Promise<void>>();

    for (const batch of batches) {
      const promise = processBatch(batch);
      executing.add(promise);

      // Control concurrency - wait if we hit the limit
      if (executing.size >= MAX_PARALLEL_BATCHES) {
        await Promise.race(executing);
      }

      // Clean up completed promises
      promise.finally(() => executing.delete(promise));
    }

    // Wait for all remaining batches to complete
    await Promise.all(executing);
  };

  await executeInParallel();
}

/**
 * Server action to validate a formula expression
 */
export async function validateFormulaExpression(
  listId: string,
  formula: string,
  columnKey?: string,
): Promise<FormulaValidationResult> {
  try {
    await requireUser();

    // Get list data to understand available columns
    const listData = await getListWithData(listId);
    if (!listData) {
      return {
        isValid: false,
        error: 'List not found',
      };
    }

    const availableColumns = listData.columns.map(col => col.key);
    const existingColumns = listData.columns.map((col: any) => ({
      key: col.key,
      formula: col.formula,
      isCalculated: col.isCalculated,
    }));

    // Pre-parse header tokens {{Header}} into A1 column letters before validation
    const preParsed = preparseHeadersToLetters(formula, listData.columns as any);
    if (preParsed.missingHeaders.length > 0) {
      return {
        isValid: false,
        error: `Unknown columns: ${preParsed.missingHeaders.join(', ')}`,
      };
    }

    // Validate with context
    const result = FormulaValidator.validateFormulaWithContext(
      preParsed.parsed,
      columnKey || 'temp',
      availableColumns,
      existingColumns,
    );

    // Attach dependencies mapped to keys (from letters + header tokens)
    if (result.isValid) {
      const depsByLetters = FormulaValidator.extractColumnKeysFromFormula(
        preParsed.parsed,
        listData.columns as any,
      );
      const deps = Array.from(
        new Set([...(result.dependencies || []), ...depsByLetters, ...preParsed.referencedKeys]),
      );
      return { ...result, dependencies: deps };
    }
    return result;
  } catch (error) {
    return {
      isValid: false,
      error: error instanceof Error ? error.message : 'Validation failed',
    };
  }
}

/**
 * Server action to create a new calculated column
 */
export async function createCalculatedColumn(
  listId: string,
  columnName: string,
  formula: string,
): Promise<{ success: boolean; error?: string; columnId?: string }> {
  try {
    const t0 = Date.now();
    console.log('[Formula/Create] Requested', { listId, columnName, formula });
    const tReqUserStart = Date.now();
    const user = await requireUser();
    console.log('[Formula/Create][timing] requireUser ms=', Date.now() - tReqUserStart);

    // Verify list belongs to user
    const tListCheckStart = Date.now();
    const list = await listsDb
      .select()
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .limit(1);
    console.log('[Formula/Create][timing] list ownership check ms=', Date.now() - tListCheckStart);

    if (list.length === 0) {
      return { success: false, error: 'List not found or access denied' };
    }

    // Get current list data
    const tLoadStart = Date.now();
    const listData = await getListWithData(listId);
    if (!listData) {
      return { success: false, error: 'Failed to load list data' };
    }
    console.log('[Formula/Create][timing] load listData ms=', Date.now() - tLoadStart);
    console.log('[Formula/Create] Loaded list', {
      columns: listData.columns.length,
      rows: listData.rows.length,
      sampleRow0: listData.rows[0]?.data ? Object.keys(listData.rows[0].data).slice(0, 10) : [],
    });

    // Generate column key
    const columnKey = columnName.toLowerCase().replace(/[^a-z0-9]/g, '_');

    // Validate formula
    const tValidateStart = Date.now();
    const validation = await validateFormulaExpression(listId, formula, columnKey);
    console.log('[Formula/Create][timing] validation ms=', Date.now() - tValidateStart);
    if (!validation.isValid) {
      console.warn('[Formula/Create] Validation failed', validation);
      return { success: false, error: validation.error };
    }
    console.log('[Formula/Create] Validation passed', {
      dependencies: validation.dependencies,
    });

    // Get next column order
    const maxOrder = Math.max(...listData.columns.map(col => col.order), -1);
    const nextOrder = maxOrder + 1;

    // Create column definition
    const tInsertStart = Date.now();
    const [newColumn] = await listsDb
      .insert(listColumns)
      .values({
        listId,
        name: columnName,
        key: columnKey,
        type: 'string', // Default to string, could be enhanced to infer type
        order: nextOrder,
        isCalculated: true,
        formula,
        formulaInputs: validation.dependencies || [],
      })
      .returning();
    console.log('[Formula/Create] Column created', {
      id: newColumn.id,
      key: columnKey,
      order: nextOrder,
    });
    console.log('[Formula/Create][timing] insert column ms=', Date.now() - tInsertStart);

    // Calculate values for all existing rows
    if (listData.rows.length > 0) {
      const tEngineStart = Date.now();
      const formulaEngine = new ListFormulaEngine(listData);
      console.log('[Formula/Create][timing] engine init ms=', Date.now() - tEngineStart);
      // Use pre-parsed formula (letters) for evaluation as well
      const tPreparseStart = Date.now();
      const preParsed = preparseHeadersToLetters(formula, listData.columns as any);
      console.log('[Formula/Create][timing] pre-parse ms=', Date.now() - tPreparseStart);
      console.log('[Formula/Create] Pre-parsed formula', {
        original: formula,
        parsed: preParsed.parsed,
      });
      const tCalcStart = Date.now();
      const calculationResult = await formulaEngine.calculateColumnValues(preParsed.parsed);
      const calcMs = Date.now() - tCalcStart;
      console.log(
        '[Formula/Create][timing] calculation ms=',
        calcMs,
        'rows=',
        listData.rows.length,
      );
      console.log('[Formula/Create] Calculation result meta', {
        success: calculationResult.success,
        errors: calculationResult.errors?.slice(0, 3),
        sampleValues: calculationResult.values?.slice(0, 5)?.map(v => ({
          type: typeof v,
          preview:
            typeof v === 'object' && v !== null
              ? JSON.stringify(v).slice(0, 100)
              : String(v).slice(0, 100),
        })),
      });

      if (calculationResult.success) {
        // Update all rows with calculated values using batch update
        const tSaveStart = Date.now();

        // Log sample values for debugging
        for (let i = 0; i < Math.min(3, listData.rows.length); i++) {
          const calculatedValue = calculationResult.values[i];
          console.log('[Formula/Create] Row update sample', {
            rowIndex: i,
            rowId: listData.rows[i].id,
            valueType: typeof calculatedValue,
            valuePreview:
              typeof calculatedValue === 'object' && calculatedValue !== null
                ? JSON.stringify(calculatedValue).slice(0, 120)
                : String(calculatedValue).slice(0, 120),
          });
        }

        // Use optimized batch update helper
        await batchUpdateRowData(listData.rows, columnKey, calculationResult.values);

        const saveMs = Date.now() - tSaveStart;
        const batchCount = Math.ceil(listData.rows.length / 250); // Based on OPTIMAL_BATCH_SIZE
        console.log('[Formula/Create][timing] save all rows ms=', saveMs);
        console.log('[Formula/Create] Optimized batch update completed', {
          rowsUpdated: listData.rows.length,
          batchesProcessed: batchCount,
          parallelBatches: Math.min(4, batchCount),
          avgMsPerRow: Math.round((saveMs / listData.rows.length) * 100) / 100,
          avgMsPerBatch: Math.round((saveMs / batchCount) * 100) / 100,
          totalSaveTime: `${saveMs}ms`,
          optimization: 'SQL VALUES + Parallel Processing',
        });
      } else {
        // If calculation failed, clean up the column
        await listsDb.delete(listColumns).where(eq(listColumns.id, newColumn.id));
        return {
          success: false,
          error: `Formula calculation failed: ${calculationResult.errors.join(', ')}`,
        };
      }

      formulaEngine.destroy();
    }

    // Revalidate the list page
    const tRevalStart = Date.now();
    revalidatePath(`/lists/${listId}`);
    console.log('[Formula/Create][timing] revalidatePath ms=', Date.now() - tRevalStart);
    console.log('[Formula/Create][timing] total ms=', Date.now() - t0);

    return { success: true, columnId: newColumn.id };
  } catch (error) {
    console.error('Error creating calculated column:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create column',
    };
  }
}

/**
 * Server action to update an existing calculated column
 */
export async function updateCalculatedColumn(
  columnId: string,
  formula: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireUser();

    // Get the column and verify ownership
    const [column] = await listsDb
      .select({
        id: listColumns.id,
        listId: listColumns.listId,
        key: listColumns.key,
        name: listColumns.name,
        userId: lists.userId,
      })
      .from(listColumns)
      .innerJoin(lists, eq(listColumns.listId, lists.id))
      .where(eq(listColumns.id, columnId))
      .limit(1);

    if (!column) {
      return { success: false, error: 'Column not found' };
    }

    if (column.userId !== user.id) {
      return { success: false, error: 'Access denied' };
    }

    // Validate new formula
    const validation = await validateFormulaExpression(column.listId, formula, column.key);
    if (!validation.isValid) {
      return { success: false, error: validation.error };
    }

    // Get list data for recalculation
    const listData = await getListWithData(column.listId);
    if (!listData) {
      return { success: false, error: 'Failed to load list data' };
    }

    // Update column definition
    await listsDb
      .update(listColumns)
      .set({
        formula,
        formulaInputs: validation.dependencies || [],
      })
      .where(eq(listColumns.id, columnId));

    // Recalculate values if there are rows
    if (listData.rows.length > 0) {
      const formulaEngine = new ListFormulaEngine(listData);
      const calculationResult = await formulaEngine.calculateColumnValues(formula);

      if (calculationResult.success) {
        // Update all rows with new calculated values using batch update
        await batchUpdateRowData(listData.rows, column.key, calculationResult.values);
      } else {
        return {
          success: false,
          error: `Formula calculation failed: ${calculationResult.errors.join(', ')}`,
        };
      }

      formulaEngine.destroy();
    }

    // Revalidate the list page
    revalidatePath(`/lists/${column.listId}`);

    return { success: true };
  } catch (error) {
    console.error('Error updating calculated column:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to update column',
    };
  }
}

/**
 * Server action to update only the base cell value without recalculating dependents
 */
export async function updateCellValueBaseOnly(
  listId: string,
  rowId: string,
  columnKey: string,
  newValue: any,
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireUser();

    // Verify list belongs to user
    const list = await listsDb
      .select()
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .limit(1);

    if (list.length === 0) {
      return { success: false, error: 'List not found or access denied' };
    }

    // Get current row
    const [row] = await listsDb.select().from(listRows).where(eq(listRows.id, rowId)).limit(1);
    if (!row) {
      return { success: false, error: 'Row not found' };
    }

    // Update only the base cell value
    const updatedData = { ...(row.data || {}), [columnKey]: newValue };
    await listsDb.update(listRows).set({ data: updatedData }).where(eq(listRows.id, rowId));

    // Intentionally do NOT recalculate dependent columns and do NOT revalidate path
    return { success: true };
  } catch (error) {
    console.error('Error updating base cell value:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to update cell',
    };
  }
}

/**
 * Server action to update a cell value and recalculate dependent formulas
 */
export async function updateCellValue(
  listId: string,
  rowId: string,
  columnKey: string,
  newValue: any,
): Promise<{ success: boolean; error?: string; updatedCells?: Record<string, any> }> {
  try {
    const user = await requireUser();

    // Verify list belongs to user
    const list = await listsDb
      .select()
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .limit(1);

    if (list.length === 0) {
      return { success: false, error: 'List not found or access denied' };
    }

    // Get current row
    const [row] = await listsDb.select().from(listRows).where(eq(listRows.id, rowId)).limit(1);

    if (!row) {
      return { success: false, error: 'Row not found' };
    }

    // Update the base cell value
    const updatedData = { ...(row.data || {}), [columnKey]: newValue };
    await listsDb.update(listRows).set({ data: updatedData }).where(eq(listRows.id, rowId));

    // Get list data to check for dependent calculated columns
    const listData = await getListWithData(listId);
    if (!listData) {
      return { success: false, error: 'Failed to load list data' };
    }

    // Find calculated columns that depend on the changed column
    const calculatedColumns = listData.columns.filter(
      (col: any) => col.isCalculated && col.formulaInputs?.includes(columnKey),
    );

    const updatedCells: Record<string, any> = {};

    if (calculatedColumns.length > 0) {
      // Recalculate dependent formulas
      const formulaEngine = new ListFormulaEngine(listData);
      const rowIndex = listData.rows.findIndex((r: any) => r.id === rowId);

      if (rowIndex !== -1) {
        // Update the engine with the new value
        formulaEngine.updateCellValue(rowIndex, columnKey, newValue);

        // Recalculate each dependent column for this row
        for (const column of calculatedColumns) {
          const formula = (column as any).formula;
          if (formula) {
            const result = formulaEngine.calculateFormulaForRow(formula, rowIndex);

            if (!result.error) {
              // Update the row with the new calculated value
              (updatedData as any)[column.key] = result.value;
              updatedCells[column.key] = result.value;
            }
          }
        }

        // Save all updates to the database
        await listsDb.update(listRows).set({ data: updatedData }).where(eq(listRows.id, rowId));
      }

      formulaEngine.destroy();
    }

    // Revalidate the list page
    revalidatePath(`/lists/${listId}`);

    return { success: true, updatedCells };
  } catch (error) {
    console.error('Error updating cell value:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to update cell',
    };
  }
}

/**
 * Server action to recalculate formulas for specific columns
 */
export async function recalculateFormulas(
  listId: string,
  affectedColumns: string[],
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireUser();

    // Verify list belongs to user
    const list = await listsDb
      .select()
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .limit(1);

    if (list.length === 0) {
      return { success: false, error: 'List not found or access denied' };
    }

    // Get list data
    const listData = await getListWithData(listId);
    if (!listData) {
      return { success: false, error: 'Failed to load list data' };
    }

    if (listData.rows.length === 0) {
      return { success: true }; // No rows to recalculate
    }

    const formulaEngine = new ListFormulaEngine(listData);

    // Recalculate each affected column
    for (const columnKey of affectedColumns) {
      const column = listData.columns.find((col: any) => col.key === columnKey);
      if (column && (column as any).isCalculated && (column as any).formula) {
        const calculationResult = await formulaEngine.calculateColumnValues(
          (column as any).formula,
        );

        if (calculationResult.success) {
          // Update all rows with new calculated values using batch update
          await batchUpdateRowData(listData.rows, columnKey, calculationResult.values);
        } else {
          formulaEngine.destroy();
          return {
            success: false,
            error: `Failed to recalculate column ${columnKey}: ${calculationResult.errors.join(', ')}`,
          };
        }
      }
    }

    formulaEngine.destroy();

    // Revalidate the list page
    revalidatePath(`/lists/${listId}`);

    return { success: true };
  } catch (error) {
    console.error('Error recalculating formulas:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to recalculate formulas',
    };
  }
}

/**
 * Server action for bulk cell updates
 */
export async function bulkUpdateCells(
  listId: string,
  updates: CellUpdate[],
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireUser();

    // Verify list belongs to user
    const list = await listsDb
      .select()
      .from(lists)
      .where(and(eq(lists.id, listId), eq(lists.userId, user.id)))
      .limit(1);

    if (list.length === 0) {
      return { success: false, error: 'List not found or access denied' };
    }

    // Process updates in batches to avoid overwhelming the database
    const batchSize = 50;
    for (let i = 0; i < updates.length; i += batchSize) {
      const batch = updates.slice(i, i + batchSize);

      // Process each update in the batch
      for (const update of batch) {
        const [row] = await listsDb
          .select()
          .from(listRows)
          .where(eq(listRows.id, update.rowId))
          .limit(1);

        if (row) {
          const updatedData = { ...(row.data || {}), [update.columnKey]: update.value };
          await listsDb.update(listRows).set({ data: updatedData }).where(eq(listRows.id, update.rowId));
        }
      }
    }

    // Determine which calculated columns need recalculation
    const listData = await getListWithData(listId);
    if (listData) {
      const changedColumns = new Set(updates.map(update => update.columnKey));
      const affectedColumns = new Set<string>();

      changedColumns.forEach(columnKey => {
        const affected = DependencyTracker.getAffectedColumns(
          columnKey,
          DependencyTracker.buildDependencyGraph(listData.columns as any[]),
        );
        affected.forEach(col => affectedColumns.add(col));
      });

      if (affectedColumns.size > 0) {
        await recalculateFormulas(listId, Array.from(affectedColumns));
      }
    }

    // Revalidate the list page
    revalidatePath(`/lists/${listId}`);

    return { success: true };
  } catch (error) {
    console.error('Error bulk updating cells:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to update cells',
    };
  }
}
