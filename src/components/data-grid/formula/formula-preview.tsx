'use client';

import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertCircle, Eye } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface PreviewRow {
  rowIndex: number;
  value: any;
  error?: string;
}

interface FormulaPreviewProps {
  formula: string;
  previewData: PreviewRow[];
  isCalculating: boolean;
  error?: string;
  maxRows?: number;
  previewRows?: Array<{ id: string } & Record<string, any>>;
  columns?: Array<{ key: string; label: string; excelRef: string }>;
}

export function FormulaPreview({
  formula,
  previewData,
  isCalculating,
  error,
  maxRows = 10,
  previewRows = [],
  columns = [],
}: FormulaPreviewProps) {
  const displayData = useMemo(() => {
    return previewData.slice(0, maxRows);
  }, [previewData, maxRows]);

  const hasErrors = useMemo(() => {
    return displayData.some(row => row.error);
  }, [displayData]);

  // Extract column references from the formula
  const referencedColumns = useMemo(() => {
    const headerRegex = /\{\{([^}]+)\}\}/g;
    const matches = [...formula.matchAll(headerRegex)];
    const columnLabels = matches.map(match => match[1].trim());

    // Find matching columns by label
    return columns.filter(col => columnLabels.includes(col.label));
  }, [formula, columns]);

  const formatValue = (value: any): string => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    if (typeof value === 'number') {
      // Format numbers with proper precision
      return Number.isInteger(value) ? value.toString() : value.toFixed(2);
    }
    return String(value);
  };

  const getValueType = (value: any): string => {
    if (value === null || value === undefined) return 'empty';
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'number') return 'number';
    if (typeof value === 'string') return 'text';
    return 'unknown';
  };

  if (!formula.trim()) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Eye size={16} />
            Preview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-muted-foreground py-4 text-center text-sm">
            Enter a formula to see preview results
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Eye size={16} />
          Preview ({displayData.length} rows)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertCircle size={16} />
            <AlertDescription className="text-sm">{error}</AlertDescription>
          </Alert>
        )}

        {hasErrors && !error && (
          <Alert variant="destructive">
            <AlertCircle size={16} />
            <AlertDescription className="text-sm">
              Some rows have calculation errors
            </AlertDescription>
          </Alert>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-muted/30 border-b">
                <th className="text-muted-foreground px-3 py-2 text-left text-xs font-medium">
                  Row
                </th>
                {referencedColumns.map(col => (
                  <th
                    key={col.key}
                    className="text-muted-foreground px-3 py-2 text-left text-xs font-medium"
                  >
                    {col.label}
                  </th>
                ))}
                <th className="text-muted-foreground px-3 py-2 text-left text-xs font-medium">
                  Result
                </th>
              </tr>
            </thead>
            <tbody>
              {isCalculating
                ? // Loading skeleton
                  Array.from({ length: Math.min(5, maxRows) }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2">
                        <Skeleton className="h-4 w-8" />
                      </td>
                      {referencedColumns.map(col => (
                        <td key={col.key} className="px-3 py-2">
                          <Skeleton className="h-4 w-20" />
                        </td>
                      ))}
                      <td className="px-3 py-2">
                        <Skeleton className="h-4 w-24" />
                      </td>
                    </tr>
                  ))
                : // Actual preview data
                  displayData.map(row => {
                    const rowData = previewRows[row.rowIndex] || {};
                    return (
                      <tr key={row.rowIndex} className="border-border/30 border-b last:border-0">
                        <td className="text-muted-foreground px-3 py-2 font-mono text-xs">
                          {row.rowIndex + 1}
                        </td>
                        {referencedColumns.map(col => (
                          <td key={col.key} className="px-3 py-2 text-xs">
                            <span
                              className="max-w-32 truncate"
                              title={String(rowData[col.key] || '')}
                            >
                              {formatValue(rowData[col.key])}
                            </span>
                          </td>
                        ))}
                        <td className="px-3 py-2 text-xs">
                          {row.error ? (
                            <Badge variant="destructive" className="text-xs">
                              Error
                            </Badge>
                          ) : (
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="text-xs">
                                {getValueType(row.value)}
                              </Badge>
                              <span
                                className="max-w-32 truncate font-mono"
                                title={formatValue(row.value)}
                              >
                                {formatValue(row.value)}
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>

        {previewData.length > maxRows && (
          <div className="text-muted-foreground border-t pt-2 text-center text-xs">
            + {previewData.length - maxRows} more rows
          </div>
        )}
      </CardContent>
    </Card>
  );
}
