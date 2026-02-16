import { HyperFormula } from 'hyperformula';
import type { FormulaValidationResult, DependencyGraph, FormulaListColumn } from './types';
import { buildColumnMappings } from './utils';

/**
 * Validation utilities for formula expressions
 */
export class FormulaValidator {
  private static tempInstance: HyperFormula | null = null;

  /**
   * Get or create a temporary HyperFormula instance for validation
   */
  private static getTempInstance(): HyperFormula {
    if (!this.tempInstance) {
      this.tempInstance = HyperFormula.buildEmpty({
        licenseKey: 'gpl-v3',
      });
    }
    return this.tempInstance;
  }

  /**
   * Validate formula syntax without context
   */
  public static validateFormulaSyntax(formula: string): FormulaValidationResult {
    try {
      const normalizedFormula = formula.startsWith('=') ? formula : `=${formula}`;
      const hf = this.getTempInstance();

      const isValid = hf.validateFormula(normalizedFormula);

      return {
        isValid,
        error: isValid ? undefined : 'Invalid formula syntax',
      };
    } catch (error) {
      return {
        isValid: false,
        error: error instanceof Error ? error.message : 'Validation error',
      };
    }
  }

  /**
   * Extract column references from formula
   */
  public static extractColumnReferences(formula: string): string[] {
    const references: Set<string> = new Set();

    // Match various column reference patterns:
    // A1, B2, A:A, B1:C5, A:C, etc.
    const patterns = [
      /\b([A-Z]+)\d+\b/g, // Single cell references like A1, B2
      /\b([A-Z]+):([A-Z]+)\b/g, // Column range references like A:A, A:C
      /\b([A-Z]+)\d+:([A-Z]+)\d+\b/g, // Cell range references like A1:B5
    ];

    patterns.forEach(pattern => {
      let match;
      while ((match = pattern.exec(formula)) !== null) {
        if (match[1]) references.add(match[1]);
        if (match[2]) references.add(match[2]);
      }
    });

    return Array.from(references).sort();
  }

  /**
   * Check if formula has circular dependencies
   */
  public static hasCircularDependency(
    formulaColumn: string,
    formula: string,
    existingColumns: Array<{ key: string; formula?: string; isCalculated?: boolean }>,
  ): boolean {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCircularRef = (columnKey: string): boolean => {
      if (recursionStack.has(columnKey)) {
        return true; // Circular dependency found
      }

      if (visited.has(columnKey)) {
        return false; // Already processed
      }

      visited.add(columnKey);
      recursionStack.add(columnKey);

      // Find the column and check its dependencies
      const column = existingColumns.find(col => col.key === columnKey);
      if (column?.isCalculated && column.formula) {
        const dependencies = this.extractColumnReferences(column.formula);

        for (const dep of dependencies) {
          if (hasCircularRef(dep)) {
            return true;
          }
        }
      }

      recursionStack.delete(columnKey);
      return false;
    };

    // Check dependencies of the new formula
    const dependencies = this.extractColumnReferences(formula);

    for (const dep of dependencies) {
      if (dep === formulaColumn || hasCircularRef(dep)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Validate column references exist
   */
  public static validateColumnReferences(
    formula: string,
    availableColumns: string[],
  ): FormulaValidationResult {
    const references = this.extractColumnReferences(formula);
    const availableSet = new Set(availableColumns);
    const invalidRefs = references.filter(ref => !availableSet.has(ref));

    if (invalidRefs.length > 0) {
      return {
        isValid: false,
        error: `Invalid column references: ${invalidRefs.join(', ')}`,
        dependencies: references,
      };
    }

    return {
      isValid: true,
      dependencies: references,
    };
  }

  /**
   * Extract column keys from a formula that uses A1 letters by mapping letters to keys with current columns.
   */
  public static extractColumnKeysFromFormula(
    formula: string,
    columns: FormulaListColumn[],
  ): string[] {
    const { letterToKey } = buildColumnMappings(columns);
    const letters = this.extractColumnReferences(formula);
    const keys = new Set<string>();
    letters.forEach(l => {
      const key = letterToKey.get(l);
      if (key) keys.add(key);
    });
    return Array.from(keys);
  }

  /**
   * Build dependency graph for all calculated columns
   */
  public static buildDependencyGraph(
    columns: Array<{ key: string; formula?: string; isCalculated?: boolean }>,
  ): DependencyGraph {
    const graph: DependencyGraph = {
      nodes: new Set(),
      edges: new Map(),
    };

    // Add all column keys as nodes
    columns.forEach(col => {
      graph.nodes.add(col.key);
      graph.edges.set(col.key, new Set());
    });

    // Build edges based on formula dependencies
    columns.forEach(col => {
      if (col.isCalculated && col.formula) {
        const dependencies = this.extractColumnReferences(col.formula);
        dependencies.forEach(dep => {
          if (graph.nodes.has(dep)) {
            // dep -> col.key (dep influences col.key)
            if (!graph.edges.has(dep)) {
              graph.edges.set(dep, new Set());
            }
            graph.edges.get(dep)!.add(col.key);
          }
        });
      }
    });

    return graph;
  }

  /**
   * Get columns affected by a change to a specific column
   */
  public static getAffectedColumns(changedColumn: string, graph: DependencyGraph): string[] {
    const affected = new Set<string>();
    const visited = new Set<string>();

    const dfs = (columnKey: string) => {
      if (visited.has(columnKey)) return;
      visited.add(columnKey);

      const dependents = graph.edges.get(columnKey);
      if (dependents) {
        dependents.forEach(dependent => {
          affected.add(dependent);
          dfs(dependent); // Recursively find dependents of dependents
        });
      }
    };

    dfs(changedColumn);
    return Array.from(affected);
  }

  /**
   * Validate complete formula with context
   */
  public static validateFormulaWithContext(
    formula: string,
    columnKey: string,
    availableColumns: string[],
    existingColumns: Array<{ key: string; formula?: string; isCalculated?: boolean }>,
  ): FormulaValidationResult {
    // 1. Check syntax
    const syntaxResult = this.validateFormulaSyntax(formula);
    if (!syntaxResult.isValid) {
      return syntaxResult;
    }

    // 2. Check column references
    const referencesResult = this.validateColumnReferences(formula, availableColumns);
    if (!referencesResult.isValid) {
      return referencesResult;
    }

    // 3. Check for circular dependencies
    if (this.hasCircularDependency(columnKey, formula, existingColumns)) {
      return {
        isValid: false,
        error: 'Circular dependency detected',
        dependencies: referencesResult.dependencies,
      };
    }

    return {
      isValid: true,
      dependencies: referencesResult.dependencies,
    };
  }

  /**
   * Suggest formula corrections for common errors
   */
  public static suggestCorrections(formula: string): string[] {
    const suggestions: string[] = [];

    // Common correction patterns
    if (!formula.startsWith('=')) {
      suggestions.push(`Add '=' at the beginning: =${formula}`);
    }

    // Check for unmatched parentheses
    const openParens = (formula.match(/\(/g) || []).length;
    const closeParens = (formula.match(/\)/g) || []).length;

    if (openParens > closeParens) {
      suggestions.push(`Add ${openParens - closeParens} closing parenthesis(es)`);
    } else if (closeParens > openParens) {
      suggestions.push(`Remove ${closeParens - openParens} closing parenthesis(es)`);
    }

    // Check for common function typos
    const commonFunctions = ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN', 'IF'];
    const functionRegex = /\b([A-Z]+)\s*\(/g;
    let match;

    while ((match = functionRegex.exec(formula.toUpperCase())) !== null) {
      const func = match[1];
      if (!commonFunctions.includes(func)) {
        const closest = this.findClosestFunction(func, commonFunctions);
        if (closest) {
          suggestions.push(`Did you mean '${closest}' instead of '${func}'?`);
        }
      }
    }

    return suggestions;
  }

  /**
   * Find closest matching function name using Levenshtein distance
   */
  private static findClosestFunction(input: string, functions: string[]): string | null {
    let minDistance = Infinity;
    let closest = null;

    for (const func of functions) {
      const distance = this.levenshteinDistance(input, func);
      if (distance < minDistance && distance <= 2) {
        // Only suggest if distance is reasonable
        minDistance = distance;
        closest = func;
      }
    }

    return closest;
  }

  /**
   * Calculate Levenshtein distance between two strings
   */
  private static levenshteinDistance(str1: string, str2: string): number {
    const matrix = Array(str2.length + 1)
      .fill(null)
      .map(() => Array(str1.length + 1).fill(null));

    for (let i = 0; i <= str1.length; i++) matrix[0][i] = i;
    for (let j = 0; j <= str2.length; j++) matrix[j][0] = j;

    for (let j = 1; j <= str2.length; j++) {
      for (let i = 1; i <= str1.length; i++) {
        const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[j][i] = Math.min(
          matrix[j][i - 1] + 1, // deletion
          matrix[j - 1][i] + 1, // insertion
          matrix[j - 1][i - 1] + indicator, // substitution
        );
      }
    }

    return matrix[str2.length][str1.length];
  }

  /**
   * Clean up resources
   */
  public static cleanup(): void {
    this.tempInstance = null;
  }
}
