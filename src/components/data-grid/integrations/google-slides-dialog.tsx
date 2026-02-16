'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { Loader2, AlertCircle, FileText, Play, Filter } from 'lucide-react';
import { toast } from 'sonner';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ConditionalFormulaBuilder } from '@/components/data-grid/conditional/conditional-formula-builder';
import { evaluateConditionOnRows, validateConditionalFormula } from '@/lib/conditional/evaluate-condition';
import { TemplateInput } from '@/components/data-grid/http-api/template-input';
import type { ListColumn } from '@/db/schema';

import { GoogleConnectionSelect } from '@/components/integrations/google/google-connection-select';
import { PresentationSelect } from '@/components/integrations/google/presentation-select';
import { FolderSelect } from '@/components/integrations/google/folder-select';
import { ColumnMappingSelect, type ColumnMapping } from './column-mapping-select';

import { extractPlaceholders } from '@/lib/integrations/google/slides-actions';
import { createIntegrationColumn } from '@/lib/integrations/column-actions';
import { submitEnrichmentJob, getWebSocketUrl } from '@/lib/aws-enrichment-client';

interface GoogleSlidesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  columns: Array<{ key: string; name: string }>;
  rows: Array<{ id: string; rowIndex: number; data: Record<string, unknown> }>;
  selectedRowIds?: string[];
  onComplete?: () => void;
}

interface PlaceholderInfo {
  placeholder: string;
  originalText: string;
  slideIndex: number;
  elementType: string;
}

export function GoogleSlidesDialog({
  open,
  onOpenChange,
  listId,
  columns,
  rows,
  selectedRowIds,
  onComplete,
}: GoogleSlidesDialogProps) {
  // State
  const [columnName, setColumnName] = useState('Presentation');
  const [connectionId, setConnectionId] = useState<string>('');
  const [presentationId, setPresentationId] = useState<string>('');
  const [presentationName, setPresentationName] = useState<string>('');
  const [folderId, setFolderId] = useState<string>('root');
  const [titleTemplate, setTitleTemplate] = useState<string>('');
  
  // Placeholder extraction
  const [extractingPlaceholders, setExtractingPlaceholders] = useState(false);
  const [placeholders, setPlaceholders] = useState<PlaceholderInfo[]>([]);
  const [placeholderMappings, setPlaceholderMappings] = useState<Record<string, ColumnMapping | null>>({});
  
  // Submission
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Conditional runs state
  const [conditionalEnabled, setConditionalEnabled] = useState(false);
  const [conditionalFormula, setConditionalFormula] = useState('');
  const [showConditional, setShowConditional] = useState(false);

  // Sample rows for template input and column mapping
  const sampleRows = useMemo(() => {
    return rows.slice(0, 5).map(r => r.data);
  }, [rows]);

  // Available columns for conditional formula
  const availableColumns = useMemo(() => {
    return columns.map(col => ({
      key: col.key,
      name: col.name,
    })) as ListColumn[];
  }, [columns]);

  // Validate conditional formula
  const isConditionalValid = useMemo(() => {
    if (!conditionalEnabled || !conditionalFormula.trim()) return false;
    const res = validateConditionalFormula(conditionalFormula, availableColumns);
    return res.isValid;
  }, [conditionalEnabled, conditionalFormula, availableColumns]);

  // Filter rows based on conditional formula
  const filteredRowsForConditional = useMemo(() => {
    if (!conditionalEnabled || !conditionalFormula.trim() || !isConditionalValid) {
      return rows;
    }
    
    const rowsWithData = rows.map((row) => ({
      id: row.id,
      data: row.data,
      rowIndex: row.rowIndex,
    }));
    
    const evaluation = evaluateConditionOnRows(
      conditionalFormula,
      rowsWithData,
      availableColumns
    );
    
    return evaluation.passedRows.map(r => rows.find(row => row.id === r.id)!).filter(Boolean);
  }, [conditionalEnabled, conditionalFormula, isConditionalValid, rows, availableColumns]);

  // Preview rows for conditional builder
  const previewRows = useMemo(() => {
    return rows.slice(0, 10).map((row) => ({
      id: row.id,
      data: row.data as Record<string, unknown>,
    }));
  }, [rows]);

  // Determine which rows to process
  const rowsToProcess = useMemo(() => {
    const baseRows = selectedRowIds && selectedRowIds.length > 0
      ? rows.filter(r => selectedRowIds.includes(r.id))
      : rows;
    
    if (conditionalEnabled && filteredRowsForConditional.length < rows.length) {
      return baseRows.filter(r => filteredRowsForConditional.some(fr => fr.id === r.id));
    }
    return baseRows;
  }, [rows, selectedRowIds, conditionalEnabled, filteredRowsForConditional]);

  // Extract placeholders when template is selected
  useEffect(() => {
    if (presentationId && connectionId) {
      handleExtractPlaceholders();
    } else {
      setPlaceholders([]);
      setPlaceholderMappings({});
    }
  }, [presentationId, connectionId]);

  const handleExtractPlaceholders = async () => {
    setExtractingPlaceholders(true);
    setPlaceholders([]);
    setPlaceholderMappings({});

    try {
      const result = await extractPlaceholders(connectionId, presentationId);
      
      if (result.success && result.placeholders) {
        setPlaceholders(result.placeholders);
        
        // Auto-map placeholders that match column names
        const autoMappings: Record<string, ColumnMapping | null> = {};
        result.placeholders.forEach(p => {
          const matchingColumn = columns.find(
            col => col.key.toLowerCase() === p.placeholder.toLowerCase() ||
                   col.name.toLowerCase() === p.placeholder.toLowerCase()
          );
          
          if (matchingColumn) {
            autoMappings[p.placeholder] = {
              columnKey: matchingColumn.key,
              columnName: matchingColumn.name,
            };
          } else {
            autoMappings[p.placeholder] = null;
          }
        });
        setPlaceholderMappings(autoMappings);
        
        if (result.placeholders.length === 0) {
          toast.info('No placeholders found in template. Add {{placeholder}} text to your slides.');
        }
      } else {
        toast.error(result.error || 'Failed to extract placeholders');
      }
    } catch (error) {
      console.error('Error extracting placeholders:', error);
      toast.error('Failed to extract placeholders');
    } finally {
      setExtractingPlaceholders(false);
    }
  };

  const handlePlaceholderMappingChange = (placeholder: string, mapping: ColumnMapping | null) => {
    setPlaceholderMappings(prev => ({
      ...prev,
      [placeholder]: mapping,
    }));
  };

  const handlePresentationChange = (id: string, name: string) => {
    setPresentationId(id);
    setPresentationName(name);
  };

  // Check if all required placeholders are mapped
  const allPlaceholdersMapped = useMemo(() => {
    return placeholders.every(p => placeholderMappings[p.placeholder] != null);
  }, [placeholders, placeholderMappings]);

  const canSubmit = 
    connectionId && 
    presentationId && 
    titleTemplate.trim() && 
    columnName.trim() &&
    (placeholders.length === 0 || allPlaceholdersMapped);

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setIsSubmitting(true);
    try {
      // Build integration config
      const integrationConfig = {
        integrationKey: 'google_slides.create_presentation',
        connectionId,
        inputMappings: {
          _template_id: {
            columnKey: '__static__',
            columnName: 'Template ID',
            staticValue: presentationId,
          },
          _folder_id: {
            columnKey: '__static__',
            columnName: 'Folder ID',
            staticValue: folderId,
          },
          _title: {
            columnKey: '__template__',
            columnName: 'Title Template',
            template: titleTemplate,
          },
          // Add placeholder mappings
          ...Object.fromEntries(
            Object.entries(placeholderMappings)
              .filter(([, v]) => v != null)
              .map(([k, v]) => [k, v!])
          ),
        },
      };

      // 1. Create the column
      const columnResult = await createIntegrationColumn(
        listId,
        columnName.trim(),
        'google_slides.create_presentation',
        connectionId,
        integrationConfig.inputMappings,
        conditionalEnabled ? conditionalFormula.trim() : undefined,
        conditionalEnabled
      );

      if (!columnResult.success) {
        toast.error(columnResult.error || 'Failed to create column');
        return;
      }

      const newColumnKey = columnResult.column.key;

      // 2. Submit the enrichment job
      const jobResult = await submitEnrichmentJob({
        listId,
        rows: rowsToProcess.map(r => ({
          rowId: r.id,
          rowIndex: r.rowIndex,
          data: r.data,
        })),
        prompt: '',
        taskType: 'integration',
        columnKey: newColumnKey,
        integrationConfig,
      });

      // 3. Dispatch event for WebSocket connection
      const websocketUrl = getWebSocketUrl(jobResult.jobId);
      window.dispatchEvent(
        new CustomEvent('enrichment:jobSubmitted', {
          detail: {
            jobId: jobResult.jobId,
            websocketUrl,
            listId,
            columnKey: newColumnKey,
            rowCount: rowsToProcess.length,
          },
        })
      );

      toast.success(`Creating presentations for ${rowsToProcess.length} rows`);
      onOpenChange(false);
      onComplete?.();
      
    } catch (error) {
      console.error('Submit error:', error);
      toast.error('Failed to run Google Slides integration');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="flex-shrink-0 w-8 h-8 rounded-md bg-background border border-border flex items-center justify-center overflow-hidden">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
                <path fill="#FBBC04" d="M3 3h18v4H3z"/>
                <path fill="#EA4335" d="M3 7h18v4H3z"/>
                <path fill="#34A853" d="M3 11h18v4H3z"/>
                <path fill="#4285F4" d="M3 15h18v4H3z"/>
              </svg>
            </div>
            <span className="truncate">Google Slides</span>
            <span className="text-sm text-muted-foreground font-normal">Create Presentation</span>
          </DialogTitle>
          <DialogDescription>
            Create personalized presentations at scale from a Google Slides template
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Column Name */}
          <div className="space-y-2">
            <Label htmlFor="column-name">Column Name</Label>
            <Input
              id="column-name"
              value={columnName}
              onChange={e => setColumnName(e.target.value)}
              placeholder="Enter column name..."
            />
          </div>

          <Separator />

          {/* Google Account Connection */}
          <div className="space-y-3">
            <Label>Google Account</Label>
            <GoogleConnectionSelect
              value={connectionId}
              onValueChange={setConnectionId}
            />
          </div>

          <Separator />

          {/* Template Selection */}
          {connectionId && (
            <div className="space-y-3">
              <Label>Template Presentation</Label>
              <PresentationSelect
                connectionId={connectionId}
                value={presentationId}
                onValueChange={handlePresentationChange}
              />
              {presentationId && extractingPlaceholders && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting placeholders from template...
                </div>
              )}
            </div>
          )}

          {/* Folder Selection */}
          {connectionId && presentationId && (
            <div className="space-y-3">
              <Label>Output Folder (Optional)</Label>
              <FolderSelect
                connectionId={connectionId}
                value={folderId}
                onValueChange={setFolderId}
              />
            </div>
          )}

          {/* Title Template */}
          {connectionId && presentationId && !extractingPlaceholders && (
            <div className="space-y-3">
              <Label htmlFor="title-template">
                Presentation Title
                <span className="text-xs text-muted-foreground ml-2">
                  Use &#123;&#123; and &#125;&#125; for column references
                </span>
              </Label>
              <TemplateInput
                value={titleTemplate}
                onChange={setTitleTemplate}
                columns={columns.map(c => ({ key: c.key, label: c.name }))}
                sampleRows={sampleRows}
                placeholder="e.g., {{company_name}} - Sales Deck"
              />
            </div>
          )}

          {/* Placeholder Mappings */}
          {placeholders.length > 0 && !extractingPlaceholders && (
            <>
              <Separator />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Map Placeholders to Columns</Label>
                  <Badge variant="secondary">
                    {placeholders.length} placeholder{placeholders.length !== 1 ? 's' : ''} found
                  </Badge>
                </div>
                <Alert>
                  <FileText className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    Found <span className="font-medium">{placeholders.length}</span> placeholder
                    {placeholders.length !== 1 ? 's' : ''} in your template. Map each to a column value.
                  </AlertDescription>
                </Alert>
                <div className="space-y-3 max-h-[300px] overflow-y-auto">
                  {placeholders.map((placeholder) => (
                    <div key={placeholder.placeholder} className="space-y-2">
                      <Label className="text-xs">
                        <code className="px-1.5 py-0.5 bg-muted rounded text-xs">
                          {placeholder.originalText}
                        </code>
                        <span className="text-muted-foreground ml-2">
                          (Slide {placeholder.slideIndex + 1})
                        </span>
                      </Label>
                      <ColumnMappingSelect
                        value={placeholderMappings[placeholder.placeholder]}
                        onChange={(mapping) =>
                          handlePlaceholderMappingChange(placeholder.placeholder, mapping)
                        }
                        columns={columns}
                        sampleRows={sampleRows}
                        placeholder="Select column..."
                      />
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Conditional Runs */}
          <Collapsible open={showConditional} onOpenChange={setShowConditional}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="w-full justify-start">
                <Filter className="mr-2 h-4 w-4" />
                Only run if (optional)
                {conditionalEnabled && isConditionalValid && (
                  <Badge variant="secondary" className="ml-2">
                    {filteredRowsForConditional.length}/{rows.length} rows match
                  </Badge>
                )}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-3 pt-3">
              <div className="flex items-center gap-2 mb-3">
                <input
                  type="checkbox"
                  id="conditional-enabled"
                  checked={conditionalEnabled}
                  onChange={(e) => setConditionalEnabled(e.target.checked)}
                  className="h-4 w-4"
                />
                <Label htmlFor="conditional-enabled" className="cursor-pointer">
                  Enable conditional filtering
                </Label>
              </div>
              {conditionalEnabled && (
                <ConditionalFormulaBuilder
                  formula={conditionalFormula}
                  onFormulaChange={setConditionalFormula}
                  availableColumns={availableColumns}
                  previewRows={previewRows}
                />
              )}
            </CollapsibleContent>
          </Collapsible>
        </div>

        <DialogFooter>
          <div className="flex items-center justify-between w-full">
            <div className="text-sm text-muted-foreground">
              {rowsToProcess.length} row{rowsToProcess.length !== 1 ? 's' : ''} will be processed
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={!canSubmit || isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Play className="mr-2 h-4 w-4" />
                    Create Presentations
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
