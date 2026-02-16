'use client';

import { forwardRef, useImperativeHandle } from 'react';
import { ICellRendererParams } from 'ag-grid-community';
import { SquareFunctionIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface FormulaColumnCellRendererProps extends ICellRendererParams {
  // Additional props if needed in the future
  [key: string]: unknown;
}

export const FormulaColumnCellRenderer = forwardRef<any, FormulaColumnCellRendererProps>(
  (props, ref) => {
    const { value, colDef } = props;

    // Expose methods that AG Grid might call
    useImperativeHandle(ref, () => ({
      refresh: () => {
        // Called when the cell needs to refresh
        return true;
      },
    }));

    // Check if this is a calculated column
    const isCalculated = (colDef as any).isCalculated || false;
    const formula = (colDef as any).formula;

    // Format the displayed value
    const formatValue = (val: any): string => {
      if (val === null || val === undefined) return '';
      if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
      if (typeof val === 'number') {
        // Format numbers with proper precision
        return Number.isInteger(val) ? val.toString() : val.toFixed(2);
      }
      return String(val);
    };

    const displayValue = formatValue(value);

    return (
      <div className="group flex h-full items-center justify-between">
        <span className="flex-1 truncate" title={displayValue}>
          {displayValue}
        </span>

        {isCalculated && (
          <div className="opacity-60 transition-opacity group-hover:opacity-100">
            <Badge
              variant="secondary"
              className="ml-2 h-auto px-1.5 py-0.5 text-xs"
              title={formula ? `Formula: ${formula}` : 'Calculated column'}
            >
              <SquareFunctionIcon size={10} className="mr-1" />ƒ
            </Badge>
          </div>
        )}
      </div>
    );
  },
);

FormulaColumnCellRenderer.displayName = 'FormulaColumnCellRenderer';
