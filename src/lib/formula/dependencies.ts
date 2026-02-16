import type { DependencyGraph, FormulaListColumn } from './types';
import { FormulaValidator } from './validation';

/**
 * Dependency tracking utilities for formula calculations
 */
export class DependencyTracker {
  /**
   * Extract column dependencies from a formula string
   */
  public static extractColumnDependencies(formula: string): string[] {
    return FormulaValidator.extractColumnReferences(formula);
  }

  /**
   * Build complete dependency graph for all columns in a list
   */
  public static buildDependencyGraph(columns: FormulaListColumn[]): DependencyGraph {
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
        const dependencies = this.extractColumnDependencies(col.formula);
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
   * Get all columns that depend on a specific column (directly or indirectly)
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
   * Get direct dependencies of a column (columns it depends on)
   */
  public static getDirectDependencies(columnKey: string, columns: FormulaListColumn[]): string[] {
    const column = columns.find(col => col.key === columnKey);
    if (!column?.isCalculated || !column.formula) {
      return [];
    }

    return this.extractColumnDependencies(column.formula);
  }

  /**
   * Get direct dependents of a column (columns that depend on it)
   */
  public static getDirectDependents(columnKey: string, graph: DependencyGraph): string[] {
    const dependents = graph.edges.get(columnKey);
    return dependents ? Array.from(dependents) : [];
  }

  /**
   * Check if adding a formula would create a circular dependency
   */
  public static wouldCreateCircularDependency(
    targetColumn: string,
    formula: string,
    existingColumns: FormulaListColumn[],
  ): boolean {
    // Get dependencies of the new formula
    const newDependencies = this.extractColumnDependencies(formula);

    // If the target column is in its own dependencies, it's circular
    if (newDependencies.includes(targetColumn)) {
      return true;
    }

    // Build current graph
    const graph = this.buildDependencyGraph(existingColumns);

    // Simulate adding the new dependencies
    for (const dep of newDependencies) {
      if (graph.nodes.has(dep)) {
        // Check if dep eventually depends on targetColumn
        const affected = this.getAffectedColumns(dep, graph);
        if (affected.includes(targetColumn)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Get calculation order for columns (topological sort)
   */
  public static getCalculationOrder(columns: FormulaListColumn[]): string[] {
    const graph = this.buildDependencyGraph(columns);
    const order: string[] = [];
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (columnKey: string) => {
      if (visiting.has(columnKey)) {
        throw new Error(`Circular dependency detected involving column: ${columnKey}`);
      }

      if (visited.has(columnKey)) {
        return;
      }

      visiting.add(columnKey);

      // Get columns this one depends on
      const column = columns.find(col => col.key === columnKey);
      if (column?.isCalculated && column.formula) {
        const dependencies = this.extractColumnDependencies(column.formula);
        dependencies.forEach(dep => {
          if (graph.nodes.has(dep)) {
            visit(dep);
          }
        });
      }

      visiting.delete(columnKey);
      visited.add(columnKey);

      // Only add calculated columns to the order
      if (column?.isCalculated) {
        order.push(columnKey);
      }
    };

    // Visit all calculated columns
    columns
      .filter(col => col.isCalculated)
      .forEach(col => {
        if (!visited.has(col.key)) {
          visit(col.key);
        }
      });

    return order;
  }

  /**
   * Update formula inputs for a column
   */
  public static updateFormulaInputs(column: FormulaListColumn, formula: string): FormulaListColumn {
    const dependencies = this.extractColumnDependencies(formula);
    return {
      ...column,
      formula,
      formulaInputs: dependencies,
    };
  }

  /**
   * Get dependency tree for visualization
   */
  public static getDependencyTree(
    rootColumn: string,
    graph: DependencyGraph,
    maxDepth: number = 5,
  ): DependencyTree {
    const buildTree = (columnKey: string, depth: number): DependencyTree => {
      if (depth >= maxDepth) {
        return { columnKey, dependencies: [], depth };
      }

      const dependents = graph.edges.get(columnKey) || new Set();
      const dependencies = Array.from(dependents).map(dep => buildTree(dep, depth + 1));

      return { columnKey, dependencies, depth };
    };

    return buildTree(rootColumn, 0);
  }

  /**
   * Validate dependency graph for issues
   */
  public static validateDependencyGraph(columns: FormulaListColumn[]): DependencyValidationResult {
    const issues: string[] = [];
    const warnings: string[] = [];

    try {
      // Check for circular dependencies
      const calculationOrder = this.getCalculationOrder(columns);

      // Check for missing dependencies
      columns.forEach(col => {
        if (col.isCalculated && col.formula) {
          const dependencies = this.extractColumnDependencies(col.formula);
          const availableColumns = columns.map(c => c.key);

          dependencies.forEach(dep => {
            if (!availableColumns.includes(dep)) {
              issues.push(`Column '${col.key}' references non-existent column '${dep}'`);
            }
          });
        }
      });

      // Check for orphaned dependencies (columns referenced but not existing)
      const allDependencies = new Set<string>();
      const existingColumns = new Set(columns.map(col => col.key));

      columns.forEach(col => {
        if (col.isCalculated && col.formula) {
          this.extractColumnDependencies(col.formula).forEach(dep => allDependencies.add(dep));
        }
      });

      allDependencies.forEach(dep => {
        if (!existingColumns.has(dep)) {
          issues.push(`Referenced column '${dep}' does not exist`);
        }
      });

      // Check for performance warnings (deep dependency chains)
      const graph = this.buildDependencyGraph(columns);
      columns.forEach(col => {
        if (col.isCalculated) {
          const affected = this.getAffectedColumns(col.key, graph);
          if (affected.length > 10) {
            warnings.push(
              `Column '${col.key}' affects ${affected.length} other columns, which may impact performance`,
            );
          }
        }
      });

      return {
        isValid: issues.length === 0,
        issues,
        warnings,
        calculationOrder,
      };
    } catch (error) {
      return {
        isValid: false,
        issues: [error instanceof Error ? error.message : 'Unknown validation error'],
        warnings: [],
        calculationOrder: [],
      };
    }
  }
}

/**
 * Types for dependency tracking
 */
export interface DependencyTree {
  columnKey: string;
  dependencies: DependencyTree[];
  depth: number;
}

export interface DependencyValidationResult {
  isValid: boolean;
  issues: string[];
  warnings: string[];
  calculationOrder: string[];
}
