'use client';

import { HyperFormula } from 'hyperformula';
import { preparseHeadersToLetters } from '@/lib/formula/utils';
import type { ListColumn } from '@/db/schema';

export interface ConditionalEvaluationResult {
  passedRows: Array<{ id: string; data: Record<string, any>; rowIndex?: number }>;
  skippedRows: Array<{ id: string; data: Record<string, any>; rowIndex?: number }>;
  totalRows: number;
  passedCount: number;
  skippedCount: number;
  errors: string[];
}

function toHyperFormulaCellValue(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';

  if (typeof value === 'object') {
    if (value !== null && 'value' in value) {
      return toHyperFormulaCellValue((value as { value?: unknown }).value);
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  return String(value);
}

/**
 * Evaluate a conditional formula on a set of rows using HyperFormula
 * @param formula - The condition formula with {{Column Name}} syntax
 * @param rows - Array of row data
 * @param columns - Available columns for the list
 * @returns Evaluation result with passed and skipped rows
 */
export function evaluateConditionOnRows(
  formula: string,
  rows: Array<{ id: string; data: Record<string, any>; rowIndex?: number }>,
  columns: ListColumn[]
): ConditionalEvaluationResult {
  console.log('[ConditionalEvaluation] Starting evaluation', {
    formula,
    rowCount: rows.length,
    columnCount: columns.length
  });
  
  const errors: string[] = [];
  const passedRows: typeof rows = [];
  const skippedRows: typeof rows = [];

  try {
    // Return all rows if formula is empty
    if (!formula || !formula.trim()) {
      console.log('[ConditionalEvaluation] Empty formula, all rows pass');
      return {
        passedRows: rows,
        skippedRows: [],
        totalRows: rows.length,
        passedCount: rows.length,
        skippedCount: 0,
        errors: [],
      };
    }

    // Parse {{Column Name}} → Excel letters (A, B, C, etc.)
    console.log('[ConditionalEvaluation] Parsing formula headers', { formula });
    const parseResult = preparseHeadersToLetters(formula, columns as any);
    const parsedFormula = parseResult.parsed;
    
    console.log('[ConditionalEvaluation] Formula parsed', {
      originalFormula: formula,
      parsedFormula,
      missingHeaders: parseResult.missingHeaders,
      referencedKeys: parseResult.referencedKeys,
      availableColumnNames: columns.map(c => c.name)
    });
    
    if (parseResult.missingHeaders && parseResult.missingHeaders.length > 0) {
      console.error('[ConditionalEvaluation] Missing headers', parseResult.missingHeaders);
      errors.push(`Unknown column(s): ${parseResult.missingHeaders.join(', ')}`);
      return {
        passedRows: [],
        skippedRows: rows,
        totalRows: rows.length,
        passedCount: 0,
        skippedCount: rows.length,
        errors,
      };
    }

    // Create HyperFormula instance
    console.log('[ConditionalEvaluation] Creating HyperFormula instance');
    const hf = HyperFormula.buildEmpty({
      licenseKey: 'gpl-v3',
    });

    // Build sheet data: [header row, ...data rows]
    console.log('[ConditionalEvaluation] Building sheet data');
    const sheetData = [
      columns.map((col) => col.name), // Header row
      ...rows.map((row) =>
        columns.map((col) => {
          return toHyperFormulaCellValue(row.data[col.key]);
        })
      ),
    ];

    console.log('[ConditionalEvaluation] Sheet data prepared', {
      rowCount: sheetData.length,
      colCount: sheetData[0]?.length,
      headerRow: sheetData[0],
      sampleDataRow: sheetData[1]
    });

    // Add sheet to HyperFormula
    const sheetName = hf.addSheet('Sheet1');
    const sheetId = hf.getSheetId(sheetName);
    
    console.log('[ConditionalEvaluation] Sheet created', { sheetName, sheetId });
    
    if (sheetId === undefined) {
      console.error('[ConditionalEvaluation] Failed to create sheet');
      throw new Error('Failed to create sheet');
    }
    
    // Set the data in the sheet
    hf.setCellContents({ sheet: sheetId, row: 0, col: 0 }, sheetData);
    console.log('[ConditionalEvaluation] Data loaded into HyperFormula sheet');

    // Build list of Excel functions to avoid replacing them with cell refs
    const excelFunctions = [
      'AND', 'OR', 'NOT', 'IF', 'IFERROR', 'IFNA', 'IFS',
      'SUM', 'AVERAGE', 'COUNT', 'COUNTA', 'COUNTIF', 'COUNTIFS',
      'MAX', 'MIN', 'ISBLANK', 'ISNA', 'ISERROR', 'ISNUMBER', 'ISTEXT',
      'TRUE', 'FALSE', 'LEN', 'LEFT', 'RIGHT', 'MID', 'CONCAT',
      'UPPER', 'LOWER', 'TRIM', 'FIND', 'SEARCH', 'SUBSTITUTE'
    ];

    // Evaluate formula for each data row
    console.log('[ConditionalEvaluation] Starting row-by-row evaluation');
    for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
      try {
        // Convert column letters to row-specific cell references
        // Sheet has headers at row 0, so data starts at row 1
        // rowIdx=0 (first data row) -> A2, rowIdx=1 (second data row) -> A3, etc.
        const rowFormula = parsedFormula.replace(/\b([A-Z]+)\b/g, (match) => {
          if (/^[A-Z]{1,3}$/.test(match) && !excelFunctions.includes(match)) {
            return `${match}${rowIdx + 2}`; // +2 because row 0 is headers, data starts at row 1 (A2 in formulas)
          }
          return match;
        });
        
        if (rowIdx === 0) {
          console.log('[ConditionalEvaluation] Evaluating first row', {
            rowIdx,
            parsedFormula,
            rowFormula,
            rowData: rows[rowIdx].data
          });
        }
        
        // Use calculateFormula (same as formula dialog) instead of setCellContents
        const result = hf.calculateFormula(rowFormula, sheetId);
        
        if (rowIdx === 0) {
          console.log('[ConditionalEvaluation] First row result', {
            result,
            resultType: typeof result,
            isError: typeof result === 'object' && result !== null && 'type' in result
          });
        }

        // Determine if row passes the condition
        const passes = isTruthy(result);
        
        if (rowIdx === 0) {
          console.log('[ConditionalEvaluation] First row passes?', passes);
        }

        if (passes) {
          passedRows.push(rows[rowIdx]);
        } else {
          skippedRows.push(rows[rowIdx]);
        }
      } catch (rowError) {
        // If evaluation fails for a row, skip it but log the error
        const errorMsg = `Row ${rowIdx + 1}: ${rowError instanceof Error ? rowError.message : String(rowError)}`;
        console.error('[ConditionalEvaluation] Row evaluation error', {
          rowIdx,
          error: errorMsg
        });
        errors.push(errorMsg);
        skippedRows.push(rows[rowIdx]);
      }
    }
    
    console.log('[ConditionalEvaluation] Evaluation complete', {
      totalRows: rows.length,
      passedCount: passedRows.length,
      skippedCount: skippedRows.length,
      errorCount: errors.length
    });

    return {
      passedRows,
      skippedRows,
      totalRows: rows.length,
      passedCount: passedRows.length,
      skippedCount: skippedRows.length,
      errors,
    };
  } catch (error) {
    // If formula parsing or setup fails, return all rows as skipped with error
    console.error('[ConditionalEvaluation] Fatal error during evaluation', error);
    return {
      passedRows: [],
      skippedRows: rows,
      totalRows: rows.length,
      passedCount: 0,
      skippedCount: rows.length,
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

/**
 * Check if a HyperFormula result is truthy
 * Handles various result types from HyperFormula
 */
function isTruthy(value: any): boolean {
  console.log('[ConditionalEvaluation] isTruthy check', { value, valueType: typeof value });
  
  if (value === true || value === 1 || value === '1') {
    console.log('[ConditionalEvaluation] isTruthy -> TRUE (explicit true/1)');
    return true;
  }
  if (value === false || value === 0 || value === '0') {
    console.log('[ConditionalEvaluation] isTruthy -> FALSE (explicit false/0)');
    return false;
  }
  if (typeof value === 'string') {
    const lower = value.toLowerCase();
    if (lower === 'true' || lower === 'yes') {
      console.log('[ConditionalEvaluation] isTruthy -> TRUE (string true/yes)');
      return true;
    }
    if (lower === 'false' || lower === 'no') {
      console.log('[ConditionalEvaluation] isTruthy -> FALSE (string false/no)');
      return false;
    }
  }
  
  // Check if it's a HyperFormula error object
  if (typeof value === 'object' && value !== null && 'type' in value) {
    console.log('[ConditionalEvaluation] isTruthy -> FALSE (HyperFormula error)', value);
    return false;
  }
  
  // Default to falsy for safety
  console.log('[ConditionalEvaluation] isTruthy -> FALSE (default)');
  return false;
}

/**
 * Validate a conditional formula without evaluating it on data
 * @param formula - The condition formula
 * @param columns - Available columns
 * @returns Validation result with any errors
 */
export function validateConditionalFormula(
  formula: string,
  columns: ListColumn[]
): { isValid: boolean; error?: string; parsedFormula?: string } {
  try {
    console.log('[ConditionalValidation] Starting validation', { formula });
    
    if (!formula || !formula.trim()) {
      console.log('[ConditionalValidation] Empty formula, skipping validation');
      return { isValid: true };
    }

    // Parse the formula
    console.log('[ConditionalValidation] Parsing headers to letters', { 
      formula,
      columnsCount: columns.length,
      columnNames: columns.map(c => c.name)
    });
    
    const parseResult = preparseHeadersToLetters(formula, columns as any);
    const parsedFormula = parseResult.parsed;
    
    console.log('[ConditionalValidation] Parse result', { 
      originalFormula: formula,
      parsedFormula,
      missingHeaders: parseResult.missingHeaders,
      referencedKeys: parseResult.referencedKeys,
      availableColumnNames: columns.map(c => c.name)
    });
    
    if (parseResult.missingHeaders && parseResult.missingHeaders.length > 0) {
      console.warn('[ConditionalValidation] Missing headers detected', parseResult.missingHeaders);
      return {
        isValid: false,
        error: `Unknown column(s): ${parseResult.missingHeaders.join(', ')}`
      };
    }

    // Try to create a HyperFormula instance and test the formula
    console.log('[ConditionalValidation] Creating HyperFormula instance');
    const hf = HyperFormula.buildEmpty({
      licenseKey: 'gpl-v3',
    });

    // Create a dummy sheet with just headers
    const dummyData = [
      columns.map((col) => col.name),
      columns.map(() => 0), // Dummy data row
    ];

    console.log('[ConditionalValidation] Creating test sheet with dummy data', {
      rowCount: dummyData.length,
      colCount: dummyData[0]?.length
    });

    const sheetName = hf.addSheet('Test');
    const sheetId = hf.getSheetId(sheetName);
    
    console.log('[ConditionalValidation] Sheet created', { sheetName, sheetId });
    
    if (sheetId === undefined) {
      console.error('[ConditionalValidation] Failed to get sheet ID');
      return { isValid: false, error: 'Failed to create test sheet' };
    }
    
    // Set the data in the sheet
    hf.setCellContents({ sheet: sheetId, row: 0, col: 0 }, dummyData);
    console.log('[ConditionalValidation] Dummy data loaded into sheet');

    // Try to validate the formula first
    console.log('[ConditionalValidation] Validating formula syntax', { parsedFormula });
    const isValidSyntax = hf.validateFormula(parsedFormula);
    console.log('[ConditionalValidation] Syntax validation result', { isValidSyntax });
    
    if (!isValidSyntax) {
      console.warn('[ConditionalValidation] Invalid formula syntax');
      return {
        isValid: false,
        error: 'Invalid formula syntax'
      };
    }

    // Convert column letters to cell references (A -> A1, B -> B1, etc.)
    // HyperFormula requires cell references like A1, not just A
    const excelFunctions = [
      'AND', 'OR', 'NOT', 'IF', 'IFERROR', 'IFNA', 'IFS',
      'SUM', 'AVERAGE', 'COUNT', 'COUNTA', 'COUNTIF', 'COUNTIFS',
      'MAX', 'MIN', 'ISBLANK', 'ISNA', 'ISERROR', 'ISNUMBER', 'ISTEXT',
      'TRUE', 'FALSE', 'LEN', 'LEFT', 'RIGHT', 'MID', 'CONCAT',
      'UPPER', 'LOWER', 'TRIM', 'FIND', 'SEARCH', 'SUBSTITUTE'
    ];
    
    const testFormula = parsedFormula.replace(/\b([A-Z]+)\b/g, (match) => {
      // Check if it's a column letter (A-Z, AA-ZZ, etc.)
      // Don't replace function names or other keywords
      if (/^[A-Z]{1,3}$/.test(match) && !excelFunctions.includes(match)) {
        return `${match}1`; // Use row 1 (data row)
      }
      return match;
    });
    
    console.log('[ConditionalValidation] Test formula with cell refs', { 
      originalParsed: parsedFormula, 
      testFormula 
    });

    // Use calculateFormula (same as formula dialog) instead of setCellContents
    // This evaluates the formula on-the-fly without storing it
    console.log('[ConditionalValidation] Calculating test formula');
    const result = hf.calculateFormula(testFormula, sheetId);
    console.log('[ConditionalValidation] Formula evaluation result', { result, resultType: typeof result });

    // Check if result is an error
    if (typeof result === 'object' && result !== null && 'type' in result) {
      const errorType = (result as any).type || 'Invalid formula';
      const errorMessage = (result as any).message || '';
      console.error('[ConditionalValidation] Formula returned error', { 
        errorType, 
        errorMessage,
        result 
      });
      return {
        isValid: false,
        error: `Formula error: ${errorType}${errorMessage ? ` - ${errorMessage}` : ''}`,
      };
    }

    console.log('[ConditionalValidation] ✓ Validation successful');
    return {
      isValid: true,
      parsedFormula,
    };
  } catch (error) {
    console.error('[ConditionalValidation] Validation exception', error);
    return {
      isValid: false,
      error: error instanceof Error ? error.message : 'Validation error',
    };
  }
}
