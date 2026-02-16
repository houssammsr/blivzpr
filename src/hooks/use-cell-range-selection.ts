import { useCallback, useRef, useState, useEffect } from 'react';
import type { AgGridReact } from 'ag-grid-react';
import type { CellPosition } from 'ag-grid-community';

interface CellRange {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

interface ContextMenuState {
  x: number;
  y: number;
  visible: boolean;
}

export function useCellRangeSelection(gridRef: React.RefObject<AgGridReact | null>) {
  const [selectedRange, setSelectedRange] = useState<CellRange | null>(null);
  const [isGridReady, setIsGridReady] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({ x: 0, y: 0, visible: false });
  const isSelectingRef = useRef(false);
  const startCellRef = useRef<CellPosition | null>(null);

  // Get cell position from mouse event
  const getCellFromEvent = useCallback((event: MouseEvent): CellPosition | null => {
    const api = gridRef.current?.api;
    if (!api) return null;

    const cellElement = (event.target as HTMLElement).closest('.ag-cell');
    if (!cellElement) return null;

    // Get column from col-id attribute
    const colId = cellElement.getAttribute('col-id');
    
    if (!colId) return null;

    const column = api.getColumn(colId);
    if (!column) return null;

    // Get row from the parent row element
    const rowElement = cellElement.closest('.ag-row');
    if (!rowElement) return null;

    const rowIndex = rowElement.getAttribute('row-index');
    if (rowIndex === null) return null;

    const rowNode = api.getDisplayedRowAtIndex(parseInt(rowIndex, 10));
    if (!rowNode) return null;

    return {
      rowIndex: rowNode.rowIndex ?? 0,
      column: column,
    } as CellPosition;
  }, [gridRef]);

  // Calculate range from start and end positions
  const calculateRange = useCallback((start: CellPosition, end: CellPosition): CellRange | null => {
    const api = gridRef.current?.api;
    if (!api) return null;

    const allColumns = api.getAllDisplayedColumns();
    const startColIndex = allColumns.findIndex(col => col.getColId() === start.column.getColId());
    const endColIndex = allColumns.findIndex(col => col.getColId() === end.column.getColId());

    // Skip if selection includes the row number column (index 0) to avoid conflict with row selection
    if (startColIndex === 0 || endColIndex === 0) return null;

    // Force selection to stay in the same column (only vertical selection)
    // Use the starting column, ignore where the mouse moved horizontally
    const columnIndex = startColIndex;

    return {
      startRow: Math.min(start.rowIndex, end.rowIndex),
      endRow: Math.max(start.rowIndex, end.rowIndex),
      startCol: columnIndex,
      endCol: columnIndex,  // Same as startCol to lock to single column
    };
  }, [gridRef]);

  // Apply visual selection to cells
  const applyCellRangeStyles = useCallback((range: CellRange | null) => {
    const api = gridRef.current?.api;
    if (!api) return;

    // Clear previous selections
    const allCells = document.querySelectorAll('.ag-cell.cell-range-selected');
    allCells.forEach(cell => cell.classList.remove('cell-range-selected'));

    if (!range) return;

    const allColumns = api.getAllDisplayedColumns();
    
    for (let rowIndex = range.startRow; rowIndex <= range.endRow; rowIndex++) {
      const rowNode = api.getDisplayedRowAtIndex(rowIndex);
      if (!rowNode) continue;

      for (let colIndex = range.startCol; colIndex <= range.endCol; colIndex++) {
        const column = allColumns[colIndex];
        if (!column) continue;

        // Find cell using row-index on parent .ag-row and col-id on cell
        const cellElement = document.querySelector(
          `.ag-row[row-index="${rowIndex}"] .ag-cell[col-id="${column.getColId()}"]`
        );
        
        if (cellElement) {
          cellElement.classList.add('cell-range-selected');
        }
      }
    }
  }, [gridRef]);

  // Mouse down handler
  const handleMouseDown = useCallback((event: MouseEvent) => {
    // Only left click
    if (event.button !== 0) return;

    const cell = getCellFromEvent(event);
    if (!cell) return;

    // Check if clicking on checkbox or row number column
    const cellElement = (event.target as HTMLElement).closest('.ag-cell');
    const colId = cellElement?.getAttribute('col-id');
    if (!colId || colId === 'ag-Grid-AutoColumn') return;

    isSelectingRef.current = true;
    startCellRef.current = cell;

    // Add class to prevent text selection during drag
    const gridElement = document.querySelector('.ag-root');
    if (gridElement) {
      gridElement.classList.add('selecting-range');
    }

    // Clear any browser text selection
    if (window.getSelection) {
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
      }
    }

    // Prevent text selection
    event.preventDefault();

    // Clear any existing selection
    setSelectedRange(null);
    applyCellRangeStyles(null);
    
    // Close context menu when starting new selection
    setContextMenu(prev => ({ ...prev, visible: false }));
  }, [getCellFromEvent, applyCellRangeStyles]);

  // Mouse move handler
  const handleMouseMove = useCallback((event: MouseEvent) => {
    if (!isSelectingRef.current || !startCellRef.current) return;

    // Prevent text selection during drag
    event.preventDefault();

    const currentCell = getCellFromEvent(event);
    if (!currentCell) return;

    const range = calculateRange(startCellRef.current, currentCell);
    if (range) {
      setSelectedRange(range);
      applyCellRangeStyles(range);
    }
  }, [getCellFromEvent, calculateRange, applyCellRangeStyles]);

  // Mouse up handler
  const handleMouseUp = useCallback(() => {
    if (isSelectingRef.current) {
      isSelectingRef.current = false;
      
      // Remove class to re-enable text selection
      const gridElement = document.querySelector('.ag-root');
      if (gridElement) {
        gridElement.classList.remove('selecting-range');
      }
      
      // Keep the selection but stop tracking
    }
  }, []);

  // Check if a cell is within the selected range
  const isCellInSelection = useCallback((rowIndex: number, colId: string): boolean => {
    if (!selectedRange) return false;
    
    const api = gridRef.current?.api;
    if (!api) return false;

    const allColumns = api.getAllDisplayedColumns();
    const colIndex = allColumns.findIndex(col => col.getColId() === colId);

    return (
      rowIndex >= selectedRange.startRow &&
      rowIndex <= selectedRange.endRow &&
      colIndex === selectedRange.startCol
    );
  }, [selectedRange, gridRef]);

  // Right-click handler
  const handleContextMenu = useCallback((event: MouseEvent) => {
    
    const cellElement = (event.target as HTMLElement).closest('.ag-cell');
    if (!cellElement) return;

    const rowElement = cellElement.closest('.ag-row');
    if (!rowElement) return;

    const rowIndex = rowElement.getAttribute('row-index');
    const colId = cellElement.getAttribute('col-id');

    if (rowIndex === null || !colId) return;

    // Check if right-click is on a selected cell
    if (isCellInSelection(parseInt(rowIndex, 10), colId)) {
      event.preventDefault();
      setContextMenu({
        x: event.clientX,
        y: event.clientY,
        visible: true,
      });
    }
  }, [isCellInSelection]);

  // Close context menu
  const closeContextMenu = useCallback(() => {
    setContextMenu(prev => ({ ...prev, visible: false }));
  }, []);

  // Check if grid is ready
  useEffect(() => {
    const checkGridReady = () => {
      const api = gridRef.current?.api;
      if (api && !isGridReady) {
        setIsGridReady(true);
      }
    };

    // Check immediately
    checkGridReady();

    // Also check periodically in case grid loads later
    const interval = setInterval(checkGridReady, 100);

    // Stop checking after 5 seconds
    const timeout = setTimeout(() => clearInterval(interval), 5000);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [gridRef, isGridReady]);

  // Attach event listeners only when grid is ready
  useEffect(() => {
    if (!isGridReady) return;

    const api = gridRef.current?.api;
    if (!api) return;

    // Access the grid DOM element through the API
    const gridElement = document.querySelector('.ag-root');
    if (!gridElement) return;

    const gridBody = gridElement.querySelector('.ag-center-cols-viewport');
    if (!gridBody) return;
    
    gridBody.addEventListener('mousedown', handleMouseDown as EventListener);
    gridBody.addEventListener('contextmenu', handleContextMenu as EventListener);
    document.addEventListener('mousemove', handleMouseMove as EventListener);
    document.addEventListener('mouseup', handleMouseUp as EventListener);

    return () => {
      gridBody.removeEventListener('mousedown', handleMouseDown as EventListener);
      gridBody.removeEventListener('contextmenu', handleContextMenu as EventListener);
      document.removeEventListener('mousemove', handleMouseMove as EventListener);
      document.removeEventListener('mouseup', handleMouseUp as EventListener);
    };
  }, [isGridReady, handleMouseDown, handleMouseMove, handleMouseUp, handleContextMenu]);

  // Clear selection function
  const clearSelection = useCallback(() => {
    setSelectedRange(null);
    applyCellRangeStyles(null);
  }, [applyCellRangeStyles]);

  // Get selected cell values
  const getSelectedValues = useCallback((): any[][] => {
    if (!selectedRange) return [];
    
    const api = gridRef.current?.api;
    if (!api) return [];

    const allColumns = api.getAllDisplayedColumns();
    const values: any[][] = [];

    for (let rowIndex = selectedRange.startRow; rowIndex <= selectedRange.endRow; rowIndex++) {
      const rowNode = api.getDisplayedRowAtIndex(rowIndex);
      if (!rowNode) continue;

      const rowValues: any[] = [];
      for (let colIndex = selectedRange.startCol; colIndex <= selectedRange.endCol; colIndex++) {
        const column = allColumns[colIndex];
        if (!column) continue;

        // Get value from row data using column field
        const value = rowNode.data?.[column.getColId()];
        rowValues.push(value);
      }
      values.push(rowValues);
    }

    return values;
  }, [selectedRange, gridRef]);

  return {
    selectedRange,
    clearSelection,
    getSelectedValues,
    contextMenu,
    closeContextMenu,
  };
}
