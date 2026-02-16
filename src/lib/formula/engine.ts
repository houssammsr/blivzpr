import { HyperFormula } from 'hyperformula';
import type {
  FormulaListColumn,
  FormulaValidationResult,
  FormulaCalculationResult,
  ColumnMapping,
  FormulaEngineConfig,
  FormulaCellResult,
  FormulaContext,
} from './types';
import type { ListWithData } from '@/app/data/lists/lists';
import { preparseHeadersToLetters } from './utils';

/**
 * Core formula engine that integrates HyperFormula with our list data structure
 */
export class ListFormulaEngine {
  private hfInstance: HyperFormula;
  private sheetId: number;
  private columnMapping: ColumnMapping;
  private listData: ListWithData;

  constructor(listData: ListWithData, config?: FormulaEngineConfig) {
    // Initialize HyperFormula instance with proper configuration
    const hyperFormulaConfig: Partial<import('hyperformula').ConfigParams> = {
      licenseKey: 'gpl-v3',
      useArrayArithmetic: config?.useArrayArithmetic ?? true,
    };

    this.hfInstance = HyperFormula.buildEmpty(hyperFormulaConfig);

    // Add a sheet for this list - addSheet returns the sheet name (string)
    const sheetName = `list_${listData.id}`;
    const addedSheetName = this.hfInstance.addSheet(sheetName);
    const sheetId = this.hfInstance.getSheetId(addedSheetName);

    if (sheetId === undefined) {
      throw new Error(`Failed to get sheet ID for sheet: ${addedSheetName}`);
    }

    this.sheetId = sheetId;

    this.listData = listData;
    this.columnMapping = this.createColumnMapping(listData.columns as FormulaListColumn[]);

    // Initialize with existing data
    this.initializeData(listData);
  }

  /**
   * Create mapping between column keys and HyperFormula column indices/letters
   */
  private createColumnMapping(columns: FormulaListColumn[]): ColumnMapping {
    const keyToIndex = new Map<string, number>();
    const indexToKey = new Map<number, string>();
    const keyToLetter = new Map<string, string>();
    const letterToKey = new Map<string, string>();

    // Sort columns by order to maintain consistent mapping
    const sortedColumns = [...columns].sort((a, b) => a.order - b.order);

    sortedColumns.forEach((column, index) => {
      const letter = this.numberToColumnLetter(index);

      keyToIndex.set(column.key, index);
      indexToKey.set(index, column.key);
      keyToLetter.set(column.key, letter);
      letterToKey.set(letter, column.key);
    });

    return { keyToIndex, indexToKey, keyToLetter, letterToKey };
  }

  /**
   * Convert number to Excel column letter (0=A, 1=B, 25=Z, 26=AA, etc.)
   */
  private numberToColumnLetter(num: number): string {
    let result = '';
    while (num >= 0) {
      result = String.fromCharCode((num % 26) + 65) + result;
      num = Math.floor(num / 26) - 1;
    }
    return result;
  }

  /**
   * Initialize HyperFormula with existing list data
   */
  private initializeData(listData: ListWithData): void {
    if (listData.rows.length === 0) {
      return;
    }

    // Convert list data to 2D array for HyperFormula
    const tableData = listData.rows.map(row =>
      listData.columns
        .sort((a, b) => a.order - b.order)
        .map(column => this.parseValue(row.data[column.key], column.type)),
    );

    // Set data in HyperFormula
    this.hfInstance.setCellContents({ sheet: this.sheetId, row: 0, col: 0 }, tableData);
  }

  /**
   * Parse and convert values to appropriate types for HyperFormula
   */
  private parseValue(value: any, columnType: string): any {
    if (value === null || value === undefined || value === '') {
      return '';
    }

    switch (columnType) {
      case 'number':
        const num = Number(value);
        return isNaN(num) ? value : num;

      case 'boolean':
        if (typeof value === 'boolean') return value;
        if (typeof value === 'string') {
          const lower = value.toLowerCase();
          if (lower === 'true' || lower === '1') return true;
          if (lower === 'false' || lower === '0') return false;
        }
        return value;

      case 'date':
        if (value instanceof Date) return value;
        const date = new Date(value);
        return isNaN(date.getTime()) ? value : date;

      default:
        return String(value);
    }
  }

  /**
   * Validate a formula expression
   */
  public validateFormula(formula: string): FormulaValidationResult {
    try {
      // Ensure formula starts with =
      const normalizedFormula = formula.startsWith('=') ? formula : `=${formula}`;

      // Use HyperFormula's validation
      const isValid = this.hfInstance.validateFormula(normalizedFormula);

      if (!isValid) {
        return {
          isValid: false,
          error: 'Invalid formula syntax',
        };
      }

      // Extract dependencies (column references)
      const dependencies = this.extractColumnDependencies(normalizedFormula);

      return {
        isValid: true,
        dependencies,
      };
    } catch (error) {
      return {
        isValid: false,
        error: error instanceof Error ? error.message : 'Unknown validation error',
      };
    }
  }

  /**
   * Extract column dependencies from a formula
   */
  private extractColumnDependencies(formula: string): string[] {
    const dependencies: Set<string> = new Set();

    // Match column references like A1, B2, A:A, B1:C5, etc.
    const columnRegex = /\b([A-Z]+)(?:\d+|:[A-Z]+)?\b/g;
    let match;

    while ((match = columnRegex.exec(formula)) !== null) {
      const columnLetter = match[1];
      const columnKey = this.columnMapping.letterToKey.get(columnLetter);
      if (columnKey) {
        dependencies.add(columnKey);
      }
    }

    return Array.from(dependencies);
  }

  /**
   * Calculate formula values for all rows
   */
  public async calculateColumnValues(formula: string): Promise<FormulaCalculationResult> {
    try {
      const validation = this.validateFormula(formula);
      if (!validation.isValid) {
        return {
          success: false,
          values: [],
          errors: [validation.error || 'Invalid formula'],
          dependencies: [],
        };
      }

      // Support {{Header}} tokens by pre-parsing to letters using current column order
      const preParsed = preparseHeadersToLetters(formula, this.listData.columns as any);
      const normalizedFormula = preParsed.parsed.startsWith('=')
        ? preParsed.parsed
        : `=${preParsed.parsed}`;
      const results: any[] = [];
      const errors: string[] = [];
      const rowCount = this.listData.rows.length;

      for (let row = 0; row < rowCount; row++) {
        try {
          // Adapt formula for current row context
          const rowFormula = this.adaptFormulaForRow(normalizedFormula, row);
          const result = this.hfInstance.calculateFormula(rowFormula, this.sheetId);
          results.push(result);
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Calculation error';
          results.push('#ERROR');
          errors.push(`Row ${row + 1}: ${errorMessage}`);
        }
      }

      return {
        success: errors.length === 0,
        values: results,
        errors,
        dependencies: validation.dependencies || [],
      };
    } catch (error) {
      return {
        success: false,
        values: [],
        errors: [error instanceof Error ? error.message : 'Unexpected error'],
        dependencies: [],
      };
    }
  }

  /**
   * Calculate formula for a specific row
   */
  public calculateFormulaForRow(formula: string, rowIndex: number): FormulaCellResult {
    try {
      const preParsed = preparseHeadersToLetters(formula, this.listData.columns as any);
      const normalizedFormula = preParsed.parsed.startsWith('=')
        ? preParsed.parsed
        : `=${preParsed.parsed}`;
      const rowFormula = this.adaptFormulaForRow(normalizedFormula, rowIndex);
      const value = this.hfInstance.calculateFormula(rowFormula, this.sheetId);

      return {
        value,
        rowIndex,
      };
    } catch (error) {
      return {
        value: '#ERROR',
        error: error instanceof Error ? error.message : 'Calculation error',
        rowIndex,
      };
    }
  }

  /**
   * Adapt formula for specific row context
   * Converts column references to specific row references
   */
  private adaptFormulaForRow(formula: string, rowIndex: number): string {
    // Build allowed column letters set from current mapping
    const allowedLetters = new Set<string>(Array.from(this.columnMapping.letterToKey.keys()));
    const maxLetterLen = Math.max(1, ...Array.from(allowedLetters).map(s => s.length));
    const singleColRegex = new RegExp(`\\b([A-Z]{1,${maxLetterLen}})\\b`, 'g');

    // Replace column-only references (A:A) with specific row references (A1),
    // but only if both endpoints are known column letters
    let adaptedFormula = formula.replace(/\b([A-Z]+):([A-Z]+)\b/g, (match, startCol, endCol) => {
      if (!allowedLetters.has(startCol) || !allowedLetters.has(endCol)) {
        return match;
      }
      if (startCol === endCol) {
        return `${startCol}${rowIndex + 1}`;
      }
      return `${startCol}${rowIndex + 1}:${endCol}${rowIndex + 1}`;
    });

    // Replace bare column tokens (e.g., A, B, AA) with current row cell references (A1),
    // only when the token is a known column letter
    adaptedFormula = adaptedFormula.replace(singleColRegex, (m, col) => {
      if (allowedLetters.has(col)) {
        return `${col}${rowIndex + 1}`;
      }
      return m;
    });

    // Handle relative references by making them specific to current row
    adaptedFormula = adaptedFormula.replace(/\b([A-Z]+)(\d+)\b/g, (match, col, row) => {
      // If it's a relative row reference, adjust it
      const targetRow = parseInt(row);
      if (targetRow === 1) {
        // Row 1 references should point to current row
        return `${col}${rowIndex + 1}`;
      }
      return match; // Keep absolute references as is
    });

    return adaptedFormula;
  }

  /**
   * Update cell value and recalculate dependent formulas
   */
  public updateCellValue(rowIndex: number, columnKey: string, newValue: any): void {
    const columnIndex = this.columnMapping.keyToIndex.get(columnKey);
    if (columnIndex === undefined) {
      throw new Error(`Column ${columnKey} not found`);
    }

    const column = this.listData.columns.find(col => col.key === columnKey);
    const parsedValue = this.parseValue(newValue, column?.type || 'string');

    // Update in HyperFormula
    this.hfInstance.setCellContents({ sheet: this.sheetId, row: rowIndex, col: columnIndex }, [
      [parsedValue],
    ]);

    // Update in local data
    if (this.listData.rows[rowIndex]) {
      this.listData.rows[rowIndex].data[columnKey] = newValue;
    }
  }

  /**
   * Get current sheet dimensions
   */
  public getSheetDimensions(): { height: number; width: number } {
    return this.hfInstance.getSheetDimensions(this.sheetId);
  }

  /**
   * Get cell value from HyperFormula
   */
  public getCellValue(rowIndex: number, columnKey: string): any {
    const columnIndex = this.columnMapping.keyToIndex.get(columnKey);
    if (columnIndex === undefined) {
      return undefined;
    }

    return this.hfInstance.getCellValue({
      sheet: this.sheetId,
      row: rowIndex,
      col: columnIndex,
    });
  }

  /**
   * Check if cell has a formula
   */
  public doesCellHaveFormula(rowIndex: number, columnKey: string): boolean {
    const columnIndex = this.columnMapping.keyToIndex.get(columnKey);
    if (columnIndex === undefined) {
      return false;
    }

    return this.hfInstance.doesCellHaveFormula({
      sheet: this.sheetId,
      row: rowIndex,
      col: columnIndex,
    });
  }

  /**
   * Normalize formula (standardize format)
   */
  public normalizeFormula(formula: string): string {
    const normalizedFormula = formula.startsWith('=') ? formula : `=${formula}`;
    try {
      return this.hfInstance.normalizeFormula(normalizedFormula);
    } catch {
      return normalizedFormula;
    }
  }

  /**
   * Get column mapping for external use
   */
  public getColumnMapping(): ColumnMapping {
    return this.columnMapping;
  }

  /**
   * Destroy the HyperFormula instance
   */
  public destroy(): void {
    // HyperFormula doesn't have an explicit destroy method
    // Just clear references
    this.listData = null as any;
  }
}
