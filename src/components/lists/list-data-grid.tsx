'use client';

import { AgGridReact } from 'ag-grid-react';
import { ColDef, ICellRendererParams, CellValueChangedEvent } from 'ag-grid-community';
import { useTheme } from 'next-themes';
import { useMemo, useRef, useCallback, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { type ListWithData } from '@/app/data/lists/lists';
import { JsonSidePanel } from '@/components/data-grid/json-side-panel';
import { CellDoubleClickedEvent } from 'ag-grid-community';
import { extractFieldToColumn, updateColumnOrder } from '@/lib/data-grid/actions';
import { toast } from 'sonner';
import { AddColumnHeader } from '@/components/data-grid/add-column-header';
import { FormulaColumnCellRenderer } from '@/components/data-grid/formula-column-cell-renderer';
import { TextCellPopupEditor } from '@/components/data-grid/text-cell-popup-editor';
import { createCalculatedColumn, updateCellValueBaseOnly } from '@/lib/formula';
import { Button } from '@/components/ui/button';
import { Download, Play } from 'lucide-react';
import { CellRangeContextMenu } from '@/components/data-grid/cell-range-context-menu';
import { useEnrichmentWebSocket, type TaskUpdate, type JobUpdate } from '@/hooks/use-enrichment-websocket';
import { getWebSocketUrl, submitEnrichmentJob, type RowData } from '@/lib/aws-enrichment-client';
import { useCellRangeSelection } from '@/hooks/use-cell-range-selection';
import '@/styles/cell-range-selection.css';

// Using Theming API: do NOT import legacy CSS (ag-grid.css or ag-theme-*.css)

// Import AG Grid setup
import '@/lib/ag-grid-setup';
import { agGridThemeLight } from '@/styles/ag-grid-themes/ag-grid-theme-builder-light';
import { agGridThemeDark } from '@/styles/ag-grid-themes/ag-grid-theme-builder-dark';

// Lightweight skeleton renderer for pending enrichment cells
function SkeletonCellRenderer() {
  return (
    <div className="flex items-center justify-center h-full w-full">
      <div className="h-4 w-3/4 rounded-sm bg-muted animate-pulse" />
    </div>
  );
}

interface ListDataGridProps {
  listData: ListWithData;
}

export function ListDataGrid({ listData }: ListDataGridProps) {
  const { theme, resolvedTheme } = useTheme();
  const router = useRouter();
  const gridRef = useRef<AgGridReact>(null);

  // Cell range selection
  const { selectedRange, getSelectedValues, clearSelection, contextMenu, closeContextMenu } = useCellRangeSelection(gridRef);

  // State for JSON side panel
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [sidePanelData, setSidePanelData] = useState<unknown>(null);
  const [sidePanelTitle, setSidePanelTitle] = useState('Data Details');
  const [sidePanelSourceColumn, setSidePanelSourceColumn] = useState<string>('');
  const [sidePanelColumnKind, setSidePanelColumnKind] = useState<string>('normal');

  // State for AWS WebSocket enrichment
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [websocketUrl, setWebsocketUrl] = useState<string | null>(null);
  const [enrichmentProgress, setEnrichmentProgress] = useState<{total: number; completed: number; failed: number} | null>(null);

  // Handler for cell double-click events
  const onCellDoubleClicked = useCallback(
    (event: CellDoubleClickedEvent) => {
      const { colDef, value, data } = event;

      // Check if this is a JSON column
      const column = listData.columns.find(col => col.key === colDef.field);
      if (column?.type === 'jsonb') {
        // We transform rowData for grid display (value only), so fetch the full
        // original JSON object (with value + sources) from the source list data
        const rowId = (data as any)?.id as string | undefined;
        const originalRow = rowId
          ? listData.rows.find(r => r.id === rowId)
          : undefined;
        const originalCell = originalRow && originalRow.data
          ? (originalRow.data as any)[column.key]
          : undefined;

        const panelData = originalCell ?? value; // Fallback to displayed value
        setSidePanelData(panelData);
        setSidePanelTitle(`${column.name} Details`);
        setSidePanelSourceColumn(column.key);
        setSidePanelColumnKind((column as any).columnKind || 'normal');
        setSidePanelOpen(true);
      }
    },
    [listData.columns, listData.rows],
  );

  // Handler for extracting fields to new columns
  const handleExtractField = useCallback(
    async (fieldPath: string, fieldName: string, value: unknown) => {
      if (!sidePanelSourceColumn) {
        toast.error('Unable to determine source column');
        return;
      }

      try {
        toast.loading('Creating new column...', { id: 'extract-field' });

        const result = await extractFieldToColumn(
          listData.id,
          fieldPath,
          fieldName,
          sidePanelSourceColumn,
        );

        if (result.success) {
          toast.success(`Column "${fieldName}" created successfully`, { id: 'extract-field' });
          setSidePanelOpen(false);
          // Page will refresh automatically due to revalidatePath in the server action
        } else {
          toast.error(result.error || 'Failed to create column', { id: 'extract-field' });
        }
      } catch (error) {
        console.error('Error extracting field:', error);
        toast.error('An unexpected error occurred', { id: 'extract-field' });
      }
    },
    [listData.id, sidePanelSourceColumn],
  );

  // Handler for creating formula columns
  const handleCreateFormulaColumn = useCallback(
    async (columnName: string, formula: string) => {
      try {
        toast.loading('Creating formula column...', { id: 'create-formula-column' });

        await createCalculatedColumn(listData.id, columnName, formula);

        toast.success(`Formula column "${columnName}" created successfully`, {
          id: 'create-formula-column',
        });
        // Page will refresh automatically due to revalidatePath in the server action
      } catch (error) {
        console.error('Error creating formula column:', error);
        toast.error('Failed to create formula column', { id: 'create-formula-column' });
      }
    },
    [listData.id],
  );

  // Handler for cell value changes (base-only update, no dependent recalculation; applies to all columns including calculated)
  const onCellValueChanged = useCallback(
    async (event: CellValueChangedEvent) => {
      const { data, colDef, newValue, oldValue } = event;

      // Skip WebSocket-flagged updates (already persisted by backend)
      const cellKey = `${data.id}|${colDef.field}`;
      if (suppressSaveRef.current.has(cellKey)) {
        suppressSaveRef.current.delete(cellKey);
        return;
      }

      // Skip if value didn't actually change
      if (newValue === oldValue) {
        return;
      }

      try {
        // Update only the base cell value silently, without recalculating dependents
        const result = await updateCellValueBaseOnly(
          listData.id,
          data.id, // rowId
          colDef.field!, // columnKey
          newValue,
        );
        if (!result.success) {
          // Revert the change in the grid if server update failed
          event.node.setDataValue(colDef.field!, oldValue);
        }
      } catch (error) {
        console.error('Error updating base cell value:', error);
        // Revert the change in the grid on unexpected error (no toast)
        event.node.setDataValue(colDef.field!, oldValue);
      }
    },
    [listData.id],
  );

  // Determine theme class and theme object based on current site theme
  const { gridThemeClass, gridThemeObject } = useMemo(() => {
    const currentTheme = resolvedTheme || theme;
    const isDark = currentTheme === 'dark';
    return {
      // Use a single Quartz CSS theme class; color tokens come from the JS theme object
      gridThemeClass: 'ag-theme-quartz',
      gridThemeObject: isDark ? agGridThemeDark : agGridThemeLight,
    } as const;
  }, [theme, resolvedTheme]);

  // Generate available columns for formula autocomplete
  const availableColumns = useMemo(() => {
    // Build AA/AB letters using full ordered list so letters are stable
    const sorted = [...listData.columns].sort((a, b) => a.order - b.order);
    const letterForIndex = (i: number) => {
      let n = i;
      let res = '';
      while (n >= 0) {
        res = String.fromCharCode((n % 26) + 65) + res;
        n = Math.floor(n / 26) - 1;
      }
      return res;
    };
    return sorted.map((column, index) => ({
      key: column.key,
      label: column.name,
      excelRef: letterForIndex(index),
    }));
  }, [listData.columns]);

  // Build preview rows (first 10) in the same shape as rowData, to avoid ordering issues
  const previewRows = useMemo(() => {
    return listData.rows.slice(0, 10).map(row => ({
      id: row.id,
      ...(row as any).data,
      _createdAt: row.createdAt,
    }));
  }, [listData.rows]);

  // Handle enrichment completion (defined early to avoid initialization issues)
  const handleEnrichmentComplete = useCallback(() => {
    // Refresh the page data to ensure database sync
    router.refresh();
  }, [router]);

  // -----------------------------
  // Enrichment: per-cell skeletons
  // -----------------------------
  const enrichingCellsRef = useRef<Set<string>>(new Set());
  // Track WebSocket updates to avoid redundant DB saves
  const suppressSaveRef = useRef<Set<string>>(new Set());

  const isCellEnriching = useCallback((rowId?: string, columnKey?: string) => {
    if (!rowId || !columnKey) return false;
    return enrichingCellsRef.current.has(`${rowId}|${columnKey}`);
  }, []);

  const refreshCellsFor = useCallback((cells: Array<{ rowId: string; columnKey: string }>) => {
    const api = gridRef.current?.api;
    if (!api || !cells?.length) return;

    const rowNodes: any[] = [];
    const colKeys = new Set<string>();
    for (const c of cells) {
      const node = api.getRowNode(c.rowId);
      if (node) rowNodes.push(node);
      colKeys.add(c.columnKey);
    }

    if (rowNodes.length && colKeys.size) {
      api.refreshCells({
        rowNodes,
        columns: Array.from(colKeys),
        force: true,
        suppressFlash: true,
      } as any);
    }
  }, []);

  const markEnriching = useCallback((cells: Array<{ rowId: string; columnKey: string }>) => {
    if (!cells?.length) return;
    const set = enrichingCellsRef.current;
    let changed = false;
    for (const c of cells) {
      const key = `${c.rowId}|${c.columnKey}`;
      if (!set.has(key)) {
        set.add(key);
        changed = true;
      }
    }
    if (changed) {
      refreshCellsFor(cells);
    }
  }, [refreshCellsFor]);

  const unmarkEnriching = useCallback((cells: Array<{ rowId: string; columnKey: string }>) => {
    if (!cells?.length) return;
    const set = enrichingCellsRef.current;
    const changedCells: Array<{ rowId: string; columnKey: string }> = [];
    for (const c of cells) {
      const key = `${c.rowId}|${c.columnKey}`;
      if (set.delete(key)) {
        changedCells.push(c);
      }
    }
    if (changedCells.length) {
      refreshCellsFor(changedCells);
    }
  }, [refreshCellsFor]);

  const clearEnriching = useCallback(() => {
    const set = enrichingCellsRef.current;
    if (set.size) {
      const cells = Array.from(set).map(k => {
        const [rowId, columnKey] = k.split('|');
        return { rowId, columnKey };
      });
      set.clear();
      refreshCellsFor(cells);
    }
  }, [refreshCellsFor]);

  // Listen for enrichment lifecycle events from the dialog
  useEffect(() => {
    const onStart = (e: any) => {
      const detail = e?.detail || {};
      if (detail.listId !== listData.id) return;
      markEnriching(detail.cells || []);
    };
    const onBatch = (e: any) => {
      const detail = e?.detail || {};
      if (detail.listId !== listData.id) return;
      unmarkEnriching(detail.updatedCells || []);
    };
    const onComplete = (e: any) => {
      const detail = e?.detail || {};
      if (detail.listId !== listData.id) return;
      clearEnriching();
    };

    // Listen for AWS job submission events
    const onJobSubmitted = (e: any) => {
      const detail = e?.detail || {};
      if (detail.listId !== listData.id) return;
      
      console.log('[Grid] AWS job submitted:', detail);
      setActiveJobId(detail.jobId);

      try {
        // Build authenticated WebSocket URL with token & jobId
        const wsUrl = getWebSocketUrl(detail.jobId);
        setWebsocketUrl(wsUrl);
      } catch (error) {
        console.error('[Grid] Failed to build WebSocket URL:', error);
        setWebsocketUrl(null);
      }

      setEnrichmentProgress({ total: detail.rowCount, completed: 0, failed: 0 });
    };

    window.addEventListener('enrichment:start', onStart);
    window.addEventListener('enrichment:batch', onBatch);
    window.addEventListener('enrichment:complete', onComplete);
    window.addEventListener('enrichment:jobSubmitted', onJobSubmitted);
    return () => {
      window.removeEventListener('enrichment:start', onStart);
      window.removeEventListener('enrichment:batch', onBatch);
      window.removeEventListener('enrichment:complete', onComplete);
      window.removeEventListener('enrichment:jobSubmitted', onJobSubmitted);
    };
  }, [listData.id, markEnriching, unmarkEnriching, clearEnriching]);

  // WebSocket handlers for AWS enrichment
  const handleTaskUpdate = useCallback((update: TaskUpdate) => {
    console.log('[Grid] Task update received:', update);

    if (update.type === 'task_update' && update.rowId && update.columnKey && update.result) {
      const api = gridRef.current?.api;

      if (api) {
        const rowNode = api.getRowNode(update.rowId);
        if (rowNode) {
          rowNode.setDataValue(update.columnKey, update.result.value);
          unmarkEnriching([{ rowId: update.rowId, columnKey: update.columnKey }]);
        }
      }

      return;
    }

    if (update.type === 'task_completed' && update.rowId && update.columnKey && update.result) {
      // Get the column to check its type
      const column = listData.columns.find(col => col.key === update.columnKey);
      const api = gridRef.current?.api;
      
      if (api) {
        const rowNode = api.getRowNode(update.rowId);
        if (rowNode) {
          // Update cell value based on column type
          let cellValue;
          if (column?.type === 'jsonb') {
            // JSONB columns store {value, sources}
            cellValue = {
              value: update.result.value,
              sources: update.result.sources || []
            };
          } else {
            // String columns store just the value
            cellValue = update.result.value;
          }

          // Flag this cell to skip DB save (already persisted by backend)
          const cellKey = `${update.rowId}|${update.columnKey}`;
          suppressSaveRef.current.add(cellKey);

          // Update the cell directly in AG Grid
          rowNode.setDataValue(update.columnKey, cellValue);

          // Clean up flag after event loop (gives onCellValueChanged time to check)
          setTimeout(() => {
            suppressSaveRef.current.delete(cellKey);
          }, 100);

          unmarkEnriching([{ rowId: update.rowId, columnKey: update.columnKey }]);
          
          console.log('[Grid] Cell updated:', {rowId: update.rowId, columnKey: update.columnKey});
        }
      }

      // Update progress
      if (enrichmentProgress) {
        setEnrichmentProgress(prev => prev ? {
          ...prev,
          completed: prev.completed + 1
        } : null);
      }
    } else if (update.type === 'task_failed') {
      console.error('[Grid] Task failed:', update);
      if (update.rowId && update.columnKey) {
        unmarkEnriching([{ rowId: update.rowId, columnKey: update.columnKey }]);
      }

      if (enrichmentProgress) {
        setEnrichmentProgress(prev => prev ? {
          ...prev,
          failed: prev.failed + 1
        } : null);
      }
    }
  }, [listData.columns, enrichmentProgress, unmarkEnriching]);

  const handleJobProgress = useCallback((update: JobUpdate) => {
    console.log('[Grid] Job progress:', update);
    if (update.progress) {
      setEnrichmentProgress({
        total: update.progress.total,
        completed: update.progress.completed,
        failed: update.progress.failed
      });
    }
  }, []);

  // Check if the selected column is runnable (AI or Research)
  const selectedColumnInfo = useMemo(() => {
    if (!selectedRange || !gridRef.current?.api) {
      return { isRunnable: false, columnKind: null, columnName: null };
    }
    
    const api = gridRef.current.api;
    const allColumns = api.getAllDisplayedColumns();
    const selectedColumn = allColumns[selectedRange.startCol];
    
    if (!selectedColumn) {
      return { isRunnable: false, columnKind: null, columnName: null };
    }
    
    const columnKey = selectedColumn.getColId();
    const columnMeta = listData.columns.find(col => col.key === columnKey);
    
    if (!columnMeta) {
      return { isRunnable: false, columnKind: null, columnName: null };
    }
    
    const columnKind = (columnMeta as any).columnKind as string;
    const runnableKinds = ['ai', 'raven', 'falcon', 'eagle', 'scrape'];
    
    return {
      isRunnable: runnableKinds.includes(columnKind),
      columnKind,
      columnName: columnMeta.name,
    };
  }, [selectedRange, listData.columns]);

  // Handle copy selected cells
  const handleCopySelection = useCallback(() => {
    if (!selectedRange) return;
    
    const values = getSelectedValues();
    if (values.length === 0) return;

    // Since we're selecting a single column, format as newline-separated values
    const text = values.map(row => row[0] ?? '').join('\n');
    const cellCount = values.length;
    
    navigator.clipboard.writeText(text).then(() => {
      toast.success(`Copied ${cellCount} ${cellCount === 1 ? 'cell' : 'cells'} to clipboard`);
    }).catch(err => {
      console.error('Failed to copy to clipboard:', err);
      toast.error('Failed to copy to clipboard');
    });
  }, [selectedRange, getSelectedValues]);

  // Handle run selected cells (rerun AI/Research for selected rows)
  const handleRunSelection = useCallback(async () => {
    if (!selectedRange || !gridRef.current?.api) return;
    
    const api = gridRef.current.api;
    const allColumns = api.getAllDisplayedColumns();
    const selectedColumn = allColumns[selectedRange.startCol];
    
    if (!selectedColumn) {
      toast.error('Could not determine selected column');
      return;
    }
    
    const columnKey = selectedColumn.getColId();
    
    // Find the column metadata
    const columnMeta = listData.columns.find(col => col.key === columnKey);
    if (!columnMeta) {
      toast.error('Column metadata not found');
      return;
    }
    
    // Check if column is runnable (AI or Research)
    const columnKind = (columnMeta as any).columnKind as string;
    const runnableKinds = ['ai', 'raven', 'falcon', 'eagle', 'scrape'];
    
    if (!runnableKinds.includes(columnKind)) {
      toast.error('This column is not an AI, Research, or Scrape column');
      return;
    }
    
    // Extract saved configuration
    const aiPrompt = (columnMeta as any).aiPrompt as string;
    const aiReferencedColumns = (columnMeta as any).aiReferencedColumns as string[] || [];
    const aiConfig = (columnMeta as any).aiConfig as Record<string, any> || {};
    
    if (!aiPrompt) {
      toast.error('No prompt found for this column');
      return;
    }
    
    // Get selected rows
    const selectedRows: Array<{ id: string; data: Record<string, any> }> = [];
    for (let rowIndex = selectedRange.startRow; rowIndex <= selectedRange.endRow; rowIndex++) {
      const rowNode = api.getDisplayedRowAtIndex(rowIndex);
      if (rowNode?.data) {
        const rowId = rowNode.data.id;
        // Get full row data from listData.rows (not the transformed grid data)
        const originalRow = listData.rows.find(r => r.id === rowId);
        if (originalRow) {
          selectedRows.push({ id: rowId, data: originalRow.data as Record<string, any> });
        }
      }
    }
    
    if (selectedRows.length === 0) {
      toast.error('No rows selected');
      return;
    }
    
    // Build source columns mapping (column name -> column key)
    const sourceColumnMapping: Record<string, string> = {};
    aiReferencedColumns.forEach((refName: string) => {
      const col = listData.columns.find(c => c.name === refName);
      if (col) {
        sourceColumnMapping[refName] = col.key;
      }
    });
    
    // Determine task type from columnKind
    let taskType: 'aitext' | 'raven' | 'falcon_v2' | 'eagle' | 'scrape_answer';
    if (columnKind === 'ai') {
      taskType = 'aitext';
    } else if (columnKind === 'falcon') {
      taskType = 'falcon_v2';
    } else if (columnKind === 'eagle') {
      taskType = 'eagle';
    } else if (columnKind === 'scrape') {
      taskType = 'scrape_answer';
    } else {
      taskType = 'raven';
    }
    
    // Prepare enrichment rows
    const enrichmentRows: RowData[] = selectedRows.map((row, index) => ({
      rowId: row.id,
      rowIndex: index,
      data: row.data,
    }));
    
    console.log('[Grid] Rerun triggered:', {
      columnKey,
      columnKind,
      taskType,
      rowCount: enrichmentRows.length,
      aiProvider: aiConfig.llmProvider,
      useBYOK: aiConfig.useBYOK,
    });
    
    try {
      toast.success(`Running ${enrichmentRows.length} ${enrichmentRows.length === 1 ? 'row' : 'rows'}...`, { id: 'rerun-job' });
      
      // Submit job to AWS Lambda
      const jobResponse = await submitEnrichmentJob({
        listId: listData.id,
        rows: enrichmentRows,
        prompt: aiPrompt,
        taskType,
        columnKey,
        sourceColumns: sourceColumnMapping,
        // Only include AI config for non-falcon tasks (falcon doesn't use LLM)
        ...(taskType !== 'falcon_v2' && {
          aiProvider: aiConfig.llmProvider || 'openai',
          defaultModel: aiConfig.llmDefaultModel || 'gpt-4o-mini',
          fastModel: aiConfig.llmFastModel || 'gpt-4o-mini',
          reasoningModel: aiConfig.llmReasoningModel || 'gpt-4o-mini',
          useBYOK: aiConfig.useBYOK || false,
        }),
      });
            
      // Dispatch event with jobId for grid to connect WebSocket
      window.dispatchEvent(new CustomEvent('enrichment:jobSubmitted', {
        detail: {
          jobId: jobResponse.jobId,
          websocketUrl: jobResponse.websocketUrl,
          listId: listData.id,
          columnKey,
          rowCount: enrichmentRows.length,
        }
      }));
      
    } catch (error) {
      console.error('[Grid] Rerun failed:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to run enrichment', { id: 'rerun-job' });
    }
  }, [selectedRange, listData.columns, listData.rows, listData.id]);

  // Handle copy to clipboard (Ctrl+C)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'c' && selectedRange) {
        handleCopySelection();
        e.preventDefault();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedRange, handleCopySelection]);

  const handleJobComplete = useCallback((update: JobUpdate) => {
    console.log('[Grid] Job completed:', update);

    // Clear WebSocket state
    setActiveJobId(null);
    setWebsocketUrl(null);
    setEnrichmentProgress(null);

    // Refresh the page data to ensure database sync
    console.log('[Grid] Refreshing page data after job completion...');
    router.refresh();
  }, [router]);

  // Connect to WebSocket when job is submitted
  useEnrichmentWebSocket({
    jobId: activeJobId || '', // Empty string skips connection (checked in hook)
    websocketUrl: websocketUrl || '', // Empty string skips connection (checked in hook)
    onTaskUpdate: handleTaskUpdate,
    onJobProgress: handleJobProgress,
    onJobComplete: handleJobComplete,
    onError: (error) => {
      console.error('[Grid] WebSocket error:', error);
      
      // Show different messages based on error type
      if (error.type === 'Max reconnection attempts reached') {
        toast.error(
          'Connection lost. Please refresh the page to see final results.',
          { 
            duration: Infinity, // Persistent toast
            id: 'ws-max-reconnect',
            action: {
              label: 'Refresh',
              onClick: () => window.location.reload()
            }
          }
        );
      } else {
        toast.error('Connection interrupted. Retrying...', {
          id: 'ws-error',
          duration: 3000
        });
      }
    },
    autoReconnect: true,
  });

  // Generate column definitions from list schema
  const columnDefs = useMemo<ColDef[]>(() => {
    const rowNumberCol: ColDef = {
      headerName: 'N°',
      valueGetter: params => (params.node?.rowIndex ?? 0) + 1,
      pinned: 'left',
      width: 100,
      minWidth: 80,
      suppressSizeToFit: true,
      checkboxSelection: true,
      headerCheckboxSelection: true,
      headerCheckboxSelectionFilteredOnly: true,
      sortable: false,
      filter: false,
      resizable: false,
      suppressHeaderMenuButton: true,
    };

    const dataCols = listData.columns
      .sort((a, b) => a.order - b.order) // Sort columns by their order from database
      .map(column => {
        const isCalculated = (column as any).isCalculated || false;
        const formula = (column as any).formula;

        const colDef: ColDef = {
          field: column.key,
          headerName: column.name,
          sortable: true,
          filter: true,
          resizable: true,
          flex: 1,
          minWidth: 120,
          editable: true,
          cellEditor: 'textCellPopupEditor',
          // Add formula-specific properties to colDef for cell renderer
          isCalculated,
          formula,
        } as ColDef & { isCalculated: boolean; formula: string };

        // Handle different column types
        if (column.type === 'jsonb') {
          // JSONB columns should not be directly editable to prevent null writes
          colDef.editable = false;
          colDef.valueFormatter = params => {
            const value = params.value as any;
            if (value === null) return 'null';
            if (value === undefined) return 'undefined';

            // Enriched JSONB cells may be stored as { value, sources }
            // For grid display, show only the inner `value` field
            if (value && typeof value === 'object' && !Array.isArray(value) && 'value' in value) {
              const inner = value.value;
              if (inner === null || inner === undefined) return '';
              // If inner value is an object, stringify it
              if (typeof inner === 'object') {
                return JSON.stringify(inner);
              }
              return String(inner);
            }

            if (typeof value === 'object') {
              return JSON.stringify(value);
            }
            return String(value);
          };
          colDef.minWidth = 150;
        }

        // Dynamically choose renderer: skeleton during enrichment, or formula renderer for calculated columns
        colDef.cellRendererSelector = (params: any) => {
          const rowId = params?.data?.id;
          const field = params?.colDef?.field;
          if (params?.context?.enrichment?.isCellEnriching?.(rowId, field)) {
            return { component: 'skeletonCellRenderer' } as any;
          }
          if (isCalculated) {
            return { component: 'formulaColumnCellRenderer' } as any;
          }
          return undefined;
        };

        return colDef;
      });

    // Add Column button column (always at the end)
    const addColumnCol: ColDef = {
      headerName: '',
      field: 'addColumn',
      headerComponent: 'addColumnHeader',
      headerComponentParams: {
        listId: listData.id,
        availableColumns,
        fullColumns: listData.columns, // Full column data for conditional evaluation
        onCreateFormulaColumn: handleCreateFormulaColumn,
        previewRows,
        rowsForResearch: listData.rows.map(row => ({ id: row.id, data: row.data })),
        onResearchComplete: handleEnrichmentComplete, // Reuse the same refresh handler
      },
      width: 150,
      minWidth: 150,
      maxWidth: 150,
      suppressMovable: true,
      sortable: false,
      filter: false,
      resizable: false,
      lockPosition: 'right',
      cellRenderer: () => '', // Empty cell content
      //pinned: 'right',
    };

    return [rowNumberCol, ...dataCols, addColumnCol];
  }, [listData.columns, listData.id, availableColumns, handleCreateFormulaColumn, handleEnrichmentComplete]);

  // Transform row data for AG Grid (handle enriched data structure)
  const rowData = useMemo(() => {
    return listData.rows.map(row => {
      const data = row.data as Record<string, any>;
      const transformedData: Record<string, any> = { id: row.id };
      
      // Process each field to extract enriched values
      for (const [key, value] of Object.entries(data)) {
        // Check if it's an enriched structure with value and sources
        if (value && typeof value === 'object' && 'value' in value && !Array.isArray(value)) {
          transformedData[key] = value.value;
          // Store sources separately if needed
          transformedData[`${key}_sources`] = value.sources || [];
        } else {
          transformedData[key] = value;
        }
      }
      
      transformedData._createdAt = row.createdAt; // Add metadata with underscore prefix
      return transformedData;
    });
  }, [listData.rows]);

  // Default column properties
  const defaultColDef = useMemo<ColDef>(
    () => ({
      sortable: true,
      filter: true,
      resizable: true,
      cellStyle: (params: any) => {
        const value = params?.value;
        if (typeof value !== 'string') return undefined;

        const lower = value.toLowerCase();
        if (lower.includes('retrying in')) {
          return { color: '#d97706' };
        }
        if (lower.includes('rate limited') || lower.includes('rate-limited') || lower.includes('exceeded retry limit') || lower.includes('failing fast')) {
          return { color: '#dc2626' };
        }

        return undefined;
      },
    }),
    [],
  );

  // Grid options
  const gridOptions = useMemo(
    () => ({
      enableClipboard: true,
      enableCharts: false, // Community edition doesn't support charts
      rowSelection: 'multiple' as const,
      suppressRowClickSelection: true,
      animateRows: true,
      suppressCellFocus: false,
      enableCellTextSelection: true,
      ensureDomOrder: true,
      components: {
        addColumnHeader: AddColumnHeader,
        formulaColumnCellRenderer: FormulaColumnCellRenderer,
        skeletonCellRenderer: SkeletonCellRenderer,
        textCellPopupEditor: TextCellPopupEditor,
      },
    }),
    [],
  );

  // Event handlers
  const onGridReady = useCallback(() => {
    if (gridRef.current?.api) {
      // Auto-size columns to fit content
      gridRef.current.api.sizeColumnsToFit();
    }
  }, []);

  const onFirstDataRendered = useCallback(() => {
    if (gridRef.current?.api) {
      // Auto-size columns to fit content initially
      gridRef.current.api.sizeColumnsToFit();
    }
  }, []);

  // Handler for column reordering
  const onDragStopped = useCallback(async () => {
    if (!gridRef.current?.api) return;

    try {
      // Get the current column state after reordering
      const columnState = gridRef.current.api.getColumnState();

      // Filter out system columns and map to the format needed by the server
      const columnOrder = columnState
        .filter(col => col.colId && !col.colId.startsWith('ag-Grid-'))
        .map((col, index) => ({
          colId: col.colId!,
          sort: index,
        }));

      // Update column order on the server silently in the background
      await updateColumnOrder(listData.id, columnOrder);
    } catch (error) {
      // Silently handle errors - don't show toast or interrupt user experience
      console.error('Failed to update column order:', error);
    }
  }, [listData.id]);

  // Handler for CSV export
  const handleExportToCsv = useCallback(() => {
    try {
      // Get sorted columns (excluding system columns)
      const sortedColumns = [...listData.columns].sort((a, b) => a.order - b.order);
      
      // Build CSV header row
      const headers = sortedColumns.map(col => col.name);
      const csvRows: string[] = [headers.map(h => `"${h.replace(/"/g, '""')}"`).join(',')];
      
      // Build CSV data rows
      for (const row of listData.rows) {
        const rowData = row.data as Record<string, any>;
        const values = sortedColumns.map(col => {
          let value = rowData[col.key];
          
          // Handle enriched data structure (extract value from {value, sources})
          if (value && typeof value === 'object' && 'value' in value && !Array.isArray(value)) {
            value = value.value;
          }
          
          // Convert to string and escape for CSV
          if (value === null || value === undefined) {
            return '';
          } else if (typeof value === 'object') {
            // Stringify objects/arrays
            return `"${JSON.stringify(value).replace(/"/g, '""')}"`;
          } else {
            // Escape quotes and wrap in quotes
            return `"${String(value).replace(/"/g, '""')}"`;
          }
        });
        csvRows.push(values.join(','));
      }
      
      // Create CSV blob and download
      const csvContent = csvRows.join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${listData.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      toast.success('CSV exported successfully');
    } catch (error) {
      console.error('Error exporting CSV:', error);
      toast.error('Failed to export CSV');
    }
  }, [listData.rows, listData.columns, listData.name]);

  return (
    <div className={`${gridThemeClass} relative h-full w-full flex flex-col`}>
      {/* Toolbar */}
      <div className="flex items-center justify-between p-2 border-b">
        <div className="flex items-center gap-2">
          {selectedRange && (
            <>
              {selectedColumnInfo.isRunnable ? (
                <Button
                  onClick={handleRunSelection}
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 h-8"
                  title={`Re-run ${selectedColumnInfo.columnKind === 'ai' ? 'AI Text' : selectedColumnInfo.columnKind === 'scrape' ? 'Scrape' : 'Research'} for selected rows`}
                >
                  <Play className="h-3.5 w-3.5" />
                  <span className="text-xs font-medium">
                    Run {selectedRange.endRow - selectedRange.startRow + 1}
                  </span>
                </Button>
              ) : null}
              <span className="text-xs text-muted-foreground">
                {selectedRange.endRow - selectedRange.startRow + 1} {selectedRange.endRow - selectedRange.startRow + 1 === 1 ? 'cell' : 'cells'} selected
                {selectedColumnInfo.isRunnable && (
                  <span className="ml-1 text-primary">
                    in {selectedColumnInfo.columnName}
                  </span>
                )}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={handleExportToCsv}
            variant="outline"
            size="sm"
            className="gap-2"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Grid */}
      <div className="flex-1">
        <AgGridReact
        ref={gridRef}
        rowData={rowData}
        columnDefs={columnDefs}
        defaultColDef={defaultColDef}
        gridOptions={gridOptions}
        theme={gridThemeObject}
        context={{ enrichment: { isCellEnriching } }}
        onGridReady={onGridReady}
        onFirstDataRendered={onFirstDataRendered}
        onCellDoubleClicked={onCellDoubleClicked}
        onCellValueChanged={onCellValueChanged}
        onDragStopped={onDragStopped}
        getRowId={params => params.data.id}
        />
      </div>

      {/* Side Panels and Dialogs */}
      <JsonSidePanel
        isOpen={sidePanelOpen}
        onClose={() => setSidePanelOpen(false)}
        data={sidePanelData}
        title={sidePanelTitle}
        onExtractField={handleExtractField}
        columnKind={sidePanelColumnKind}
      />

      {/* Context Menu */}
      {contextMenu.visible && selectedRange && (
        <CellRangeContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          cellCount={selectedRange.endRow - selectedRange.startRow + 1}
          onClose={closeContextMenu}
          onRun={handleRunSelection}
          onCopy={handleCopySelection}
          isRunnable={selectedColumnInfo.isRunnable}
          columnKind={selectedColumnInfo.columnKind}
        />
      )}
    </div>
  );
}
