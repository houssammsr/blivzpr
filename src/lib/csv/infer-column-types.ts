export type ColumnType = 'string' | 'jsonb';

// Constants for CSV processing
export const SAMPLE_ROWS = 50;
export const PREVIEW_ROWS = 20;
export const INSERT_BATCH_SIZE = 500;
export const ACCEPTED_TYPES = ['string', 'jsonb'] as const;

/**
 * Infers column types from CSV data by analyzing sample rows
 * @param rows Array of CSV row objects
 * @param sampleRows Maximum number of rows to analyze per column
 * @returns Object mapping column names to inferred types
 */
export function inferColumnTypes(
  rows: Record<string, string>[],
  sampleRows = SAMPLE_ROWS,
): Record<string, ColumnType> {
  const out: Record<string, ColumnType> = {};
  const headers = Object.keys(rows[0] ?? {});

  headers.forEach(header => {
    out[header] = 'string'; // default type

    for (let i = 0, counted = 0; i < rows.length && counted < sampleRows; i++) {
      const raw = rows[i][header];
      const value = typeof raw === 'string' ? raw.trim() : raw;

      if (!value) continue; // ignore empty values
      counted++;

      // Short-circuit: only attempt JSON.parse if first non-space char is '{' or '['
      const firstChar = value.match(/\S/)?.[0] as string | undefined;
      if (firstChar !== '{' && firstChar !== '[') continue;

      try {
        const parsed = JSON.parse(value);
        if (parsed !== null && (Array.isArray(parsed) || typeof parsed === 'object')) {
          out[header] = 'jsonb';
        }
        if (out[header] === 'jsonb') break; // proven to be JSON, no need to check more
      } catch {
        // keep as string type
      }
    }
  });

  return out;
}

/**
 * Generates a stable database key from a column header
 * @param header The original column header
 * @returns A slugified key suitable for database use
 */
export function slugifyColumnKey(header: string): string {
  return (
    header
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '_') // replace non-alphanumeric with underscore
      .replace(/^_+|_+$/g, '') // remove leading/trailing underscores
      .replace(/_+/g, '_') || // collapse multiple underscores
    'column'
  ); // fallback for empty headers
}

/**
 * Deduplicates column headers by appending numeric suffixes
 * @param headers Array of column headers
 * @returns Array of deduplicated headers
 */
export function deduplicateHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  const result: string[] = [];

  headers.forEach(header => {
    const trimmed = header.trim() || 'column';
    const count = seen.get(trimmed) || 0;
    seen.set(trimmed, count + 1);

    if (count === 0) {
      result.push(trimmed);
    } else {
      result.push(`${trimmed}_${count + 1}`);
    }
  });

  return result;
}

/**
 * Generates column definitions from CSV headers
 * @param headers Array of column headers (already deduplicated)
 * @param types Object mapping headers to inferred types
 * @returns Array of column definitions with name, key, type, and order
 */
export function generateColumnDefinitions(
  headers: string[],
  types: Record<string, ColumnType>,
): Array<{
  name: string;
  key: string;
  type: ColumnType;
  order: number;
}> {
  const baseKeyToCount = new Map<string, number>();

  return headers.map((name, index) => {
    const baseKey = slugifyColumnKey(name) || 'column';
    const nextCount = (baseKeyToCount.get(baseKey) ?? 0) + 1;
    baseKeyToCount.set(baseKey, nextCount);

    const uniqueKey = nextCount === 1 ? baseKey : `${baseKey}_${nextCount}`;

    return {
      name,
      key: uniqueKey,
      type: types[name] || 'string',
      order: index,
    };
  });
}

/**
 * Strips BOM (Byte Order Mark) from the first header if present
 * @param header The header string to process
 * @returns Header string without BOM
 */
export function stripBom(header: string): string {
  return header?.charCodeAt(0) === 0xfeff ? header.slice(1) : header;
}
