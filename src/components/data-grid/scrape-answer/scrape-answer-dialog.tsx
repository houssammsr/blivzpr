'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { AiPromptInput } from '../formula/ai-prompt-input';
import { Loader2, Filter, Globe } from 'lucide-react';
import { hasApiKey } from '@/lib/api-services/api-keys';
import { ProviderApiKeyRequiredDialog } from '../provider-api-key-required-dialog';
import { RateLimitDialog, MAX_ROWS_NON_BYOK } from '../rate-limit-dialog';
import { AI_PROVIDER_CONFIGS } from '../ai-provider-selector';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ConditionalFormulaBuilder } from '../conditional/conditional-formula-builder';
import { evaluateConditionOnRows, validateConditionalFormula } from '@/lib/conditional/evaluate-condition';
import type { ListColumn } from '@/db/schema';
import { AiProviderSelector, type AIProvider } from '../ai-provider-selector';
import { createScrapeAnswerColumn } from '@/lib/data-grid/scrape-answer-actions';
import { submitEnrichmentJob, type RowData } from '@/lib/aws-enrichment-client';
import { InsufficientCreditsDialog } from '../insufficient-credits-dialog';
import { checkEnrichmentCredits, reserveEnrichmentCredits, type CreditCheckResult } from '@/lib/credits/enrichment-credits';
import { requiresCredits } from '@/lib/credits/credit-costs';

interface ColumnOption {
  key: string;
  label: string;
  excelRef: string;
}

interface ScrapeAnswerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  columns: ColumnOption[];
  availableColumns: ListColumn[];
  rows: Array<{ id: string } & Record<string, any>>;
  onScrapeComplete?: () => void;
}

function extractReferencedColumns(prompt: string): string[] {
  const regex = /\{\{([^}]+)\}\}/g;
  const matches = [];
  let match;

  while ((match = regex.exec(prompt)) !== null) {
    const columnName = match[1].trim();
    matches.push(columnName);
  }

  return [...new Set(matches)];
}

export function ScrapeAnswerDialog({
  open,
  onOpenChange,
  listId,
  columns,
  availableColumns,
  rows,
  onScrapeComplete,
}: ScrapeAnswerDialogProps) {
  const [columnName, setColumnName] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');

  const [aiProvider, setAiProvider] = useState<AIProvider>('openai');
  const [useBYOK, setUseBYOK] = useState(true);
  const [reasoningModel, setReasoningModel] = useState('gpt-5.2');
  const [scrapingModel, setScrapingModel] = useState('gpt-4.1-nano');

  const handleProviderChange = (provider: AIProvider, byok: boolean) => {
    setAiProvider(provider);
    setUseBYOK(byok);
  };

  const [conditionalEnabled, setConditionalEnabled] = useState(false);
  const [conditionalFormula, setConditionalFormula] = useState('');
  const [showConditional, setShowConditional] = useState(false);
  
  // Provider API key check state (for BYOK)
  const [showProviderApiKeyDialog, setShowProviderApiKeyDialog] = useState(false);
  const [isCheckingApiKey, setIsCheckingApiKey] = useState(false);
  
  // Rate limit dialog state (for non-BYOK with too many rows)
  const [showRateLimitDialog, setShowRateLimitDialog] = useState(false);

  // Credit check state
  const [showInsufficientCreditsDialog, setShowInsufficientCreditsDialog] = useState(false);
  const [creditCheckResult, setCreditCheckResult] = useState<CreditCheckResult | null>(null);
  
  useEffect(() => {
    if (open) {
      setColumnName('');
      setAiPrompt('');
      setError('');
      setConditionalEnabled(false);
      setConditionalFormula('');
      setShowConditional(false);
    }
  }, [open]);

  const referencedColumns = useMemo(() => {
    return extractReferencedColumns(aiPrompt);
  }, [aiPrompt]);

  const getBaseRefName = useCallback((refName: string) => {
    return refName.split('.')[0]?.trim() ?? '';
  }, []);

  const sourceColumnMapping = useMemo(() => {
    const mapping: Record<string, string> = {};

    referencedColumns.forEach(refName => {
      const baseRefName = getBaseRefName(refName);
      const column = columns.find(col => col.label === baseRefName);
      if (column) {
        mapping[refName] = column.key;
      }
    });

    return mapping;
  }, [referencedColumns, columns, getBaseRefName]);

  const allColumnsValid = useMemo(() => {
    return referencedColumns.every(refName => columns.some(col => col.label === getBaseRefName(refName)));
  }, [referencedColumns, columns, getBaseRefName]);

  const isConditionalValid = useMemo(() => {
    if (!conditionalEnabled || !conditionalFormula.trim()) return false;
    const res = validateConditionalFormula(conditionalFormula, availableColumns);
    return res.isValid;
  }, [conditionalEnabled, conditionalFormula, availableColumns]);

  const filteredRowsForConditional = useMemo(() => {
    if (!conditionalEnabled || !conditionalFormula.trim() || !isConditionalValid) {
      return rows;
    }

    const rowsWithData = rows.map((row, index) => ({
      id: row.id,
      data: row.data || {},
      rowIndex: index,
    }));

    const evaluation = evaluateConditionOnRows(conditionalFormula, rowsWithData, availableColumns);

    return evaluation.passedRows.map(r => rows.find(row => row.id === r.id)!).filter(Boolean);
  }, [conditionalEnabled, conditionalFormula, isConditionalValid, rows, availableColumns]);

  const previewRows = useMemo(() => {
    return rows.slice(0, 10).map((row, index) => ({
      id: row.id,
      data: row.data || {},
      rowIndex: index,
    }));
  }, [rows]);

  const promptSampleRows = useMemo(() => {
    return previewRows.map((r) => r.data);
  }, [previewRows]);

  // Core submission logic - extracted to allow partial runs
  const executeSubmission = useCallback(async (rowCountOverride?: number) => {
    const rowsToUse = rowCountOverride ?? filteredRowsForConditional.length;
    const actualRowsToProcess = filteredRowsForConditional.slice(0, rowsToUse);
    
    try {
      setIsCreating(true);
      setError('');

      const columnResult = await createScrapeAnswerColumn(
        listId,
        columnName.trim(),
        aiPrompt.trim(),
        referencedColumns,
        conditionalEnabled ? conditionalFormula : undefined,
        conditionalEnabled,
        {
          provider: aiProvider,
          defaultModel: reasoningModel,
          fastModel: scrapingModel,
          reasoningModel: reasoningModel,
          useBYOK: useBYOK,
        }
      );

      if (!columnResult.success) {
        throw new Error(columnResult.error || 'Failed to create column');
      }

      if (!columnResult.column) {
        throw new Error('Column creation succeeded but no column data returned');
      }

      const newColumnKey = columnResult.column.key;

      setIsCreating(false);
      setIsProcessing(true);

      const totalRows = rows.length;
      const skippedCount = totalRows - actualRowsToProcess.length;

      const enrichmentRows: RowData[] = actualRowsToProcess.map((row, index) => ({
        rowId: row.id,
        rowIndex: index,
        data: row.data || {},
      }));

      const jobResponse = await submitEnrichmentJob({
        listId,
        rows: enrichmentRows,
        prompt: aiPrompt.trim(),
        taskType: 'scrape_answer',
        columnKey: newColumnKey,
        sourceColumns: sourceColumnMapping,
        aiProvider: aiProvider,
        defaultModel: reasoningModel,
        reasoningModel: reasoningModel,
        fastModel: scrapingModel,
        useBYOK: useBYOK,
      });

      const successMessage = skippedCount > 0
        ? `Processing ${actualRowsToProcess.length} rows (${skippedCount} skipped).`
        : `Processing ${actualRowsToProcess.length} rows.`;

      const loadingToastId = toast.loading(successMessage);
      setTimeout(() => toast.dismiss(loadingToastId), 3000);

      window.dispatchEvent(new CustomEvent('enrichment:jobSubmitted', {
        detail: {
          jobId: jobResponse.jobId,
          websocketUrl: jobResponse.websocketUrl,
          listId,
          columnKey: newColumnKey,
          rowCount: actualRowsToProcess.length,
          taskType: 'scrape_answer',
        }
      }));

      if (onScrapeComplete) {
        onScrapeComplete();
      }

      onOpenChange(false);

    } catch (error) {
      console.error('Scrape & Answer error:', error);
      setError(error instanceof Error ? error.message : 'Scrape failed');
      toast.error(error instanceof Error ? error.message : 'Scrape failed');
    } finally {
      setIsCreating(false);
      setIsProcessing(false);
    }
  }, [columnName, aiPrompt, listId, referencedColumns, sourceColumnMapping, rows, onScrapeComplete, onOpenChange, conditionalEnabled, conditionalFormula, filteredRowsForConditional, aiProvider, reasoningModel, scrapingModel, useBYOK]);

  const handleSubmit = useCallback(async () => {
    if (!columnName.trim() || !aiPrompt.trim()) {
      setError('Please enter both column name and prompt');
      return;
    }

    if (!allColumnsValid) {
      setError('Some referenced columns do not exist');
      return;
    }

    // Check rate limit for non-BYOK usage
    if (!useBYOK && rows.length > MAX_ROWS_NON_BYOK) {
      setShowRateLimitDialog(true);
      return;
    }

    // Check for provider API key if BYOK is enabled
    if (useBYOK) {
      try {
        setIsCheckingApiKey(true);
        const hasProviderKey = await hasApiKey(aiProvider);
        setIsCheckingApiKey(false);
        
        if (!hasProviderKey) {
          setShowProviderApiKeyDialog(true);
          return;
        }
      } catch (error) {
        console.error('Error checking provider API key:', error);
        setIsCheckingApiKey(false);
      }
    }

    // Check credits before submission
    if (requiresCredits('scrape_answer')) {
      const rowCount = filteredRowsForConditional.length;
      const creditResult = await checkEnrichmentCredits('scrape_answer', rowCount);
      if (!creditResult.canAfford) {
        setCreditCheckResult(creditResult);
        setShowInsufficientCreditsDialog(true);
        return;
      }
      const reservation = await reserveEnrichmentCredits('scrape_answer', rowCount, `pending_${Date.now()}`, listId, columnName.trim());
      if (!reservation.success) {
        setError(reservation.error || 'Failed to reserve credits');
        return;
      }
    }

    // All checks passed, execute submission
    await executeSubmission();
  }, [columnName, aiPrompt, allColumnsValid, useBYOK, rows.length, aiProvider, filteredRowsForConditional.length, executeSubmission, listId]);

  const canSubmit =
    columnName.trim() &&
    aiPrompt.trim() &&
    allColumnsValid &&
    !isCreating &&
    !isProcessing &&
    !isCheckingApiKey;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe size={20} />
            Scrape & Answer Column
          </DialogTitle>
          <DialogDescription>
            Create a scrape-only column that answers questions using the company website.
            Use {`{{column names}}`} to reference existing columns (e.g. {`{{website}}`}).
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="column-name">Column Name</Label>
              <Input
                id="column-name"
                value={columnName}
                onChange={e => setColumnName(e.target.value)}
                placeholder="e.g., B2B vs B2C"
                disabled={isCreating || isProcessing}
              />
            </div>

            <AiPromptInput
              value={aiPrompt}
              onChange={setAiPrompt}
              columns={columns}
              sampleRows={promptSampleRows}
              onGenerate={async () => {}}
              isGenerating={false}
              error={error}
              label="Scrape Prompt"
              placeholder="Enter your question using {{column names}} (e.g., From the company website {{website}}, is the company B2B or B2C?)"
              showGenerateButton={false}
            />

            {referencedColumns.length > 0 && (
              <div className="space-y-2">
                <Label>Referenced Columns</Label>
                <div className="flex flex-wrap gap-2">
                  {referencedColumns.map(refName => {
                    const isValid = columns.some(col => col.label === getBaseRefName(refName));
                    return (
                      <span
                        key={refName}
                        className={`px-2 py-1 rounded-md text-sm ${
                          isValid
                            ? 'bg-primary/10 text-primary'
                            : 'bg-destructive/10 text-destructive'
                        }`}
                      >
                        {refName}
                        {!isValid && ' (not found)'}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-6">
            <AiProviderSelector
              provider={aiProvider}
              useBYOK={useBYOK}
              reasoningModel={reasoningModel}
              scrapingModel={scrapingModel}
              onProviderChange={handleProviderChange}
              onReasoningModelChange={setReasoningModel}
              onScrapingModelChange={setScrapingModel}
              label="AI Provider & Models"
            />

            <Collapsible open={showConditional} onOpenChange={setShowConditional}>
              <CollapsibleTrigger asChild>
                <div className="flex items-center space-x-2 cursor-pointer hover:bg-muted/50 p-2 rounded-md -mx-2">
                  <Checkbox
                    id="conditional-enabled"
                    checked={conditionalEnabled}
                    onCheckedChange={(checked) => {
                      setConditionalEnabled(!!checked);
                      if (checked) setShowConditional(true);
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <Label
                    htmlFor="conditional-enabled"
                    className="flex-1 cursor-pointer flex items-center gap-2 text-sm"
                  >
                    <Filter className="h-4 w-4" />
                    Only run if
                    {conditionalEnabled && filteredRowsForConditional.length !== rows.length && (
                      <span className="text-xs text-muted-foreground">
                        ({filteredRowsForConditional.length}/{rows.length})
                      </span>
                    )}
                  </Label>
                </div>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-4">
                <ConditionalFormulaBuilder
                  formula={conditionalFormula}
                  onFormulaChange={setConditionalFormula}
                  availableColumns={availableColumns}
                  previewRows={previewRows}
                />
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isCreating || isProcessing}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit}
          >
            {isCheckingApiKey ? (
              <>
                <Loader2 size={16} className="mr-2 animate-spin" />
                Checking...
              </>
            ) : isCreating ? (
              <>
                <Loader2 size={16} className="mr-2 animate-spin" />
                Creating Column...
              </>
            ) : isProcessing ? (
              <>
                <Loader2 size={16} className="mr-2 animate-spin" />
                Scraping...
              </>
            ) : (
              <>
                <Globe size={16} className="mr-2" />
                Create & Scrape
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* Provider API Key Required Dialog (for BYOK) */}
      <ProviderApiKeyRequiredDialog
        open={showProviderApiKeyDialog}
        onOpenChange={setShowProviderApiKeyDialog}
        providerName={AI_PROVIDER_CONFIGS[aiProvider].name}
      />

      {/* Rate Limit Dialog (for non-BYOK with too many rows) */}
      <RateLimitDialog
        open={showRateLimitDialog}
        onOpenChange={setShowRateLimitDialog}
        rowCount={rows.length}
      />

      {/* Insufficient Credits Dialog */}
      {creditCheckResult && (
        <InsufficientCreditsDialog
          open={showInsufficientCreditsDialog}
          onOpenChange={setShowInsufficientCreditsDialog}
          availableCredits={creditCheckResult.available}
          requiredCredits={creditCheckResult.required}
          totalRows={creditCheckResult.totalRows}
          affordableRows={creditCheckResult.affordableRows}
          costPerTask={creditCheckResult.costPerTask}
          onRunPartial={async (rowCount) => {
            setShowInsufficientCreditsDialog(false);
            const reservation = await reserveEnrichmentCredits('scrape_answer', rowCount, `partial_${Date.now()}`, listId, columnName.trim());
            if (reservation.success) {
              await executeSubmission(rowCount);
            } else {
              setError(reservation.error || 'Failed to reserve credits');
            }
          }}
          isLoading={isCreating || isProcessing}
        />
      )}

    </Dialog>
  );
}
