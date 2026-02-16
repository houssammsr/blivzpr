import type { ListColumn, ListRow } from '@/db/schema';

/**
 * Extended list column type with formula capabilities
 */
export interface FormulaListColumn extends ListColumn {
  isCalculated: boolean | null;
  formula: string | null;
  formulaInputs: string[] | null; // Array of column keys this formula depends on
}

/**
 * Formula validation result
 */
export interface FormulaValidationResult {
  isValid: boolean;
  error?: string;
  dependencies?: string[]; // Column keys that this formula depends on
}

/**
 * Formula calculation result for a single cell
 */
export interface FormulaCellResult {
  value: any;
  error?: string;
  rowIndex: number;
}

/**
 * Batch formula calculation result
 */
export interface FormulaCalculationResult {
  success: boolean;
  values: any[];
  errors: string[];
  dependencies: string[];
}

/**
 * Column mapping for HyperFormula (A, B, C... to column keys)
 */
export interface ColumnMapping {
  keyToIndex: Map<string, number>;
  indexToKey: Map<number, string>;
  keyToLetter: Map<string, string>;
  letterToKey: Map<string, string>;
}

/**
 * Cell update for bulk operations
 */
export interface CellUpdate {
  rowId: string;
  columnKey: string;
  value: any;
}

/**
 * Formula engine configuration
 */
export interface FormulaEngineConfig {
  licenseKey?: string;
  useArrayArithmetic?: boolean;
  functionArgSeparator?: ',' | ';';
  decimalSeparator?: '.' | ',';
  maxColumns?: number;
  maxRows?: number;
}

/**
 * Dependency graph for formula calculations
 */
export interface DependencyGraph {
  nodes: Set<string>; // Column keys
  edges: Map<string, Set<string>>; // Column key -> Set of dependent column keys
}

/**
 * Formula processing context
 */
export interface FormulaContext {
  listId: string;
  rowIndex: number;
  columnMapping: ColumnMapping;
  currentRowData: Record<string, any>;
}

/**
 * Named expression definition
 */
export interface NamedExpression {
  name: string;
  expression: string;
  scope?: number; // Sheet ID for local scope, undefined for global
}
