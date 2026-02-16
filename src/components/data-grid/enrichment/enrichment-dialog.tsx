'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AlertCircle, Loader2, Sparkles } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { toast } from 'sonner';
import { ListColumn } from '@/db/schema';

interface EnrichmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  columns: ListColumn[];
  rows: Array<{ id: string; data: Record<string, any> }>;
  onEnrichmentComplete?: () => void;
}

export function EnrichmentDialog({
  open,
  onOpenChange,
  listId,
  columns,
  rows,
  onEnrichmentComplete,
}: EnrichmentDialogProps) {
  const [sourceColumn, setSourceColumn] = useState<string>('');
  const [targetColumns, setTargetColumns] = useState<string[]>([]);
  const [isEnriching, setIsEnriching] = useState(false);
  const [enrichmentProgress, setEnrichmentProgress] = useState(0);
  const [totalCells, setTotalCells] = useState(0);
  const [sseConnection, setSseConnection] = useState<EventSource | null>(null);

  // Utility: dispatch window CustomEvents for grid to react without prop drilling
  const dispatchEnrichmentEvent = useCallback(
    (type: 'enrichment:start' | 'enrichment:batch' | 'enrichment:complete', detail: any) => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(type, { detail }));
      }
    },
    []
  );

  // Filter columns to only show string columns for source selection
  const stringColumns = columns.filter(col => col.type === 'string');
  
  // Filter columns to only show JSONB columns for target selection
  const jsonbColumns = columns.filter(col => col.type === 'jsonb');

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setSourceColumn('');
      setTargetColumns([]);
      setEnrichmentProgress(0);
      setTotalCells(0);
    }
  }, [open]);

  // Handle column selection toggle
  const handleTargetColumnToggle = (columnKey: string) => {
    setTargetColumns(prev => {
      if (prev.includes(columnKey)) {
        return prev.filter(key => key !== columnKey);
      }
      return [...prev, columnKey];
    });
  };

  // Prepare data for enrichment request
  const prepareEnrichmentData = () => {
    const data: Record<string, any> = {};
    
    targetColumns.forEach(targetCol => {
      data[targetCol] = {
        rows: rows.map((row, index) => ({
          rowId: row.id,
          value: row.data[sourceColumn] || '',
          rowIndex: index,
        })),
        context_values: {
          // Add any additional context if needed
          column_name: columns.find(c => c.key === targetCol)?.name || targetCol,
        },
      };
    });

    return data;
  };

  // Connect to SSE for real-time updates
  const connectToSSE = () => {
    const apiUrl = process.env.NEXT_PUBLIC_SHEETS_SEARCH_API_URL || 'http://localhost:8000';
    const sseUrl = `${apiUrl}/api/enrichment/stream`;
    console.log('🔌 [SSE DEBUG] Attempting to connect to SSE:', sseUrl);
    // Use withCredentials to send cookies for auth
    const eventSource = new EventSource(sseUrl, { withCredentials: true } as any);
    
    eventSource.onopen = (event) => {
      console.log('🔌 [SSE DEBUG] ✅ SSE connection established successfully');
      console.log('🔌 [SSE DEBUG] Connection event:', event);
      console.log('🔌 [SSE DEBUG] ReadyState:', eventSource.readyState);
    };

    eventSource.onmessage = async (event) => {
      console.log('🔌 [SSE DEBUG] 📨 Message received:', event.data);
      console.log('🔌 [SSE DEBUG] Event details:', {
        data: event.data,
        lastEventId: event.lastEventId,
        origin: event.origin,
        type: event.type
      });
      
      try {
        const data = JSON.parse(event.data);
        console.log('🔌 [SSE DEBUG] 📊 Parsed SSE data:', data);
        
        if (data.type === 'batch_update') {
          console.log('🔌 [SSE DEBUG] 🔄 Processing batch_update event');
          const { updatedCells, batchSize, timestamp } = data.data;
          console.log('🔌 [SSE DEBUG] Batch details:', {
            updatedCellsCount: updatedCells?.length || 0,
            batchSize,
            timestamp,
            updatedCells: updatedCells?.slice(0, 3) // Show first 3 for debugging
          });
          
          // Update progress
          const previousProgress = enrichmentProgress;
          setEnrichmentProgress(prev => {
            const newProgress = prev + batchSize;
            console.log('🔌 [SSE DEBUG] Progress updated:', {
              previous: prev,
              batchSize,
              new: newProgress,
              percentage: `${Math.round((newProgress / totalCells) * 100)}%`
            });
            return newProgress;
          });
          
          // Trigger data refresh for updated cells
          if (updatedCells && updatedCells.length > 0) {
            console.log('🔌 [SSE DEBUG] 🔄 Refreshing cell data for', updatedCells.length, 'cells');
            // Notify grid to unmark skeletons for these cells immediately
            try {
              dispatchEnrichmentEvent('enrichment:batch', { listId, updatedCells });
            } catch (e) {
              console.warn('Event dispatch failed for enrichment:batch', e);
            }
            await refreshCellData(updatedCells);
          } else {
            console.warn('🔌 [SSE DEBUG] ⚠️ No updated cells in batch_update event');
          }
        } else if (data.type === 'connected') {
          console.log('🔌 [SSE DEBUG] ✅ Connected to enrichment stream');
        } else if (data.type === 'ping') {
          console.log('🔌 [SSE DEBUG] 💓 Keepalive ping received');
        } else {
          console.log('🔌 [SSE DEBUG] ❓ Unknown event type:', data.type);
        }
      } catch (error) {
        console.error('🔌 [SSE DEBUG] ❌ Error parsing SSE event:', error);
        console.error('🔌 [SSE DEBUG] Raw event data:', event.data);
      }
    };

    eventSource.onerror = (error) => {
      console.error('🔌 [SSE DEBUG] ❌ SSE connection error:', error);
      console.error('🔌 [SSE DEBUG] EventSource readyState:', eventSource.readyState);
      console.error('🔌 [SSE DEBUG] EventSource url:', eventSource.url);
      
      // Log readyState meanings
      const readyStates = {
        0: 'CONNECTING',
        1: 'OPEN', 
        2: 'CLOSED'
      };
      //console.error('🔌 [SSE DEBUG] Connection state:', readyStates[eventSource.readyState] || 'UNKNOWN');
      
      // Do not auto-close here; keep connection for possible transient errors.
      // We'll close explicitly in enrichment finally block.
      try {
        // Some browsers fire onerror before onopen; guard against premature close
        if (eventSource.readyState === 2 /* CLOSED */) {
          eventSource.close();
          setSseConnection(null);
        }
      } catch (e) {
        console.error('🔌 [SSE DEBUG] Error while handling SSE onerror cleanup:', e);
      }
      
      // Show user-friendly error
      toast.error('Real-time updates connection lost. Enrichment will continue in background.');
    };

    setSseConnection(eventSource);
  };

  // Refresh cell data after receiving SSE update
  const refreshCellData = async (updatedCells: Array<{ rowId: string; columnKey: string }>) => {
    const startTime = Date.now();
    console.log('🔄 [REFRESH DEBUG] Starting cell data refresh for', updatedCells.length, 'cells');
    console.log('🔄 [REFRESH DEBUG] Updated cells details:', updatedCells);
    
    try {
      console.log('🔄 [REFRESH DEBUG] Importing enrichment actions...');
      const { fetchEnrichedCells } = await import('@/lib/data-grid/enrichment-actions');
      
      console.log('🔄 [REFRESH DEBUG] Calling fetchEnrichedCells with:', {
        listId,
        cellCount: updatedCells.length,
        sampleCells: updatedCells.slice(0, 2)
      });
      
      const enrichedData = await fetchEnrichedCells(listId, updatedCells);
      const fetchTime = Date.now() - startTime;
      
      console.log('🔄 [REFRESH DEBUG] ✅ fetchEnrichedCells completed in', fetchTime, 'ms');
      console.log('🔄 [REFRESH DEBUG] Enriched data received:', {
        dataLength: enrichedData?.length || 0,
        sampleData: enrichedData?.slice(0, 2) || 'No data'
      });
      
      // Update AG Grid with new data
      if (onEnrichmentComplete) {
        console.log('🔄 [REFRESH DEBUG] Calling onEnrichmentComplete to refresh grid...');
        onEnrichmentComplete();
        console.log('🔄 [REFRESH DEBUG] ✅ Grid refresh triggered');
      } else {
        console.warn('🔄 [REFRESH DEBUG] ⚠️ onEnrichmentComplete callback not available');
      }
      
      const totalTime = Date.now() - startTime;
      console.log('🔄 [REFRESH DEBUG] ✅ Cell refresh completed in', totalTime, 'ms total');
      
    } catch (error) {
      const errorTime = Date.now() - startTime;
      console.error('🔄 [REFRESH DEBUG] ❌ Error refreshing cell data after', errorTime, 'ms:', error);
      console.error('🔄 [REFRESH DEBUG] Error details:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : 'No stack trace',
        updatedCells
      });
      
      // Show user-friendly error
      toast.error('Failed to refresh grid data. Please refresh the page.');
    }
  };

  // Start enrichment process
  const handleEnrichment = async () => {
    if (!sourceColumn || targetColumns.length === 0) {
      toast.error('Please select a source column and at least one target column');
      return;
    }

    try {
      setIsEnriching(true);
      const totalCellsCount = targetColumns.length * rows.length;
      setTotalCells(totalCellsCount);
      setEnrichmentProgress(0);

      // Connect to SSE for real-time updates
      console.log('🚀 [ENRICHMENT DEBUG] Connecting to SSE before starting enrichment...');
      connectToSSE();

      // Compute all target cells to mark as enriching in the grid
      const targetCells = targetColumns.flatMap(columnKey =>
        rows.map(r => ({ rowId: r.id, columnKey }))
      );
      try {
        dispatchEnrichmentEvent('enrichment:start', {
          listId,
          cells: targetCells,
        });
      } catch (e) {
        console.warn('Event dispatch failed for enrichment:start', e);
      }

      // Close dialog immediately so user can see real-time updates in the grid
      console.log('🚀 [ENRICHMENT DEBUG] Closing dialog to show grid updates...');
      onOpenChange(false);
      
      // Show toast to indicate enrichment started
      console.log('🚀 [ENRICHMENT DEBUG] Enrichment process starting:', {
        totalCells: totalCellsCount,
        targetColumns: targetColumns.length,
        rows: rows.length,
        sourceColumn
      });

      // Prepare request data
      const enrichmentData = prepareEnrichmentData();
      
      // Make enrichment request with session cookies
      const apiUrl = process.env.NEXT_PUBLIC_SHEETS_SEARCH_API_URL || 'http://localhost:8000';
      const response = await fetch(`${apiUrl}/api/enrich-table?provider=gemini`, {
        method: 'POST',
        credentials: 'include', // Send session cookies automatically
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          listId,
          data: enrichmentData,
        }),
      });

      if (!response.ok) {
        if (response.status === 401) {
          // Session expired - show error and redirect
          toast.error('Session expired. Please log in again.');
          window.location.href = '/login';
          return;
        }
        const error = await response.text();
        throw new Error(error || 'Enrichment failed');
      }

      const result = await response.json();
      console.log('Enrichment completed:', result);
      
      toast.success(
        `Enrichment completed! ${result.total_completions} cells enriched in ${result.batch_writes} batches.`
      );

      // Refresh the grid data
      if (onEnrichmentComplete) {
        onEnrichmentComplete();
      }

    } catch (error) {
      console.error('Enrichment error:', error);
      toast.error(error instanceof Error ? error.message : 'Enrichment failed');
    } finally {
      setIsEnriching(false);
      // Clean up SSE connection
      if (sseConnection) {
        sseConnection.close();
        setSseConnection(null);
      }
      // Notify grid that enrichment is complete to clear any remaining skeletons
      try {
        dispatchEnrichmentEvent('enrichment:complete', { listId });
      } catch (e) {
        console.warn('Event dispatch failed for enrichment:complete', e);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            AI Data Enrichment
          </DialogTitle>
          <DialogDescription>
            Select a source column and target columns to enrich with AI-powered data.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Source Column Selection */}
          <div className="space-y-2">
            <Label htmlFor="source-column">Source Column (Company Name)</Label>
            <Select value={sourceColumn} onValueChange={setSourceColumn}>
              <SelectTrigger id="source-column">
                <SelectValue placeholder="Select the column containing company names" />
              </SelectTrigger>
              <SelectContent>
                {stringColumns.map(column => (
                  <SelectItem key={column.key} value={column.key}>
                    {column.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              This column will be used as the source for enrichment
            </p>
          </div>

          {/* Target Columns Selection */}
          <div className="space-y-2">
            <Label>Target Columns to Enrich</Label>
            {jsonbColumns.length > 0 ? (
              <ScrollArea className="h-[200px] w-full rounded-md border p-4">
                <div className="space-y-2">
                  {jsonbColumns.map(column => (
                    <div key={column.key} className="flex items-center space-x-2">
                      <Checkbox
                        id={column.key}
                        checked={targetColumns.includes(column.key)}
                        onCheckedChange={() => handleTargetColumnToggle(column.key)}
                      />
                      <Label
                        htmlFor={column.key}
                        className="text-sm font-normal cursor-pointer flex-1"
                      >
                        {column.name}
                      </Label>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            ) : (
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  No JSONB columns available. Create multi-text columns first to enable enrichment.
                </AlertDescription>
              </Alert>
            )}
            <p className="text-xs text-muted-foreground">
              Select one or more columns to populate with enriched data
            </p>
          </div>

          {/* Progress Display */}
          {isEnriching && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Enrichment Progress</span>
                <span>{enrichmentProgress} / {totalCells} cells</span>
              </div>
              <div className="h-2 bg-secondary rounded-full overflow-hidden">
                <div 
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${(enrichmentProgress / totalCells) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isEnriching}
          >
            Cancel
          </Button>
          <Button
            onClick={handleEnrichment}
            disabled={
              isEnriching || 
              !sourceColumn || 
              targetColumns.length === 0 ||
              jsonbColumns.length === 0
            }
          >
            {isEnriching ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Enriching...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                Start Enrichment
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
