import type { FormulaListColumn } from './types';

/** Build stable mappings for columns based on their display order. */
export function buildColumnMappings(columns: FormulaListColumn[]) {
  const sorted = [...columns].sort((a, b) => a.order - b.order);
  const keyToIndex = new Map<string, number>();
  const indexToKey = new Map<number, string>();
  const keyToLetter = new Map<string, string>();
  const letterToKey = new Map<string, string>();
  const nameToKey = new Map<string, string>();
  const keyToName = new Map<string, string>();

  sorted.forEach((col, i) => {
    const letter = numberToColumnLetter(i);
    keyToIndex.set(col.key, i);
    indexToKey.set(i, col.key);
    keyToLetter.set(col.key, letter);
    letterToKey.set(letter, col.key);
    nameToKey.set(col.name, col.key);
    keyToName.set(col.key, col.name);
  });

  return { keyToIndex, indexToKey, keyToLetter, letterToKey, nameToKey, keyToName };
}

/** Convert 0-based column index to Excel-like letters (A, B, ... Z, AA, AB, ...). */
export function numberToColumnLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

/**
 * Replace {{Header Name}} tokens with corresponding column letters using current column order.
 * Returns the parsed string and any headers that could not be resolved.
 */
export function preparseHeadersToLetters(
  formula: string,
  columns: FormulaListColumn[],
): { parsed: string; missingHeaders: string[]; referencedKeys: string[] } {
  const { keyToLetter, nameToKey } = buildColumnMappings(columns);
  const missing = new Set<string>();
  const referencedKeys = new Set<string>();
  const parsed = formula.replace(/\{\{([^}]+)\}\}/g, (m, rawName) => {
    const header = String(rawName).trim();
    const key = nameToKey.get(header);
    if (!key) {
      missing.add(header);
      return m; // keep original so validation will fail later
    }
    referencedKeys.add(key);
    const letter = keyToLetter.get(key);
    return letter ?? m;
  });
  return {
    parsed: parsed,
    missingHeaders: Array.from(missing),
    referencedKeys: Array.from(referencedKeys),
  };
}

/** Extract header names referenced inside {{...}} in a formula. */
export function extractHeaderNames(formula: string): string[] {
  const names = new Set<string>();
  formula.replace(/\{\{([^}]+)\}\}/g, (_m, rawName) => {
    names.add(String(rawName).trim());
    return '';
  });
  return Array.from(names);
}
