'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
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
import { BrainCircuit, Loader2, Filter } from 'lucide-react';
import { hasApiKey } from '@/lib/api-services/api-keys';
import { BraveApiKeyRequiredDialog } from './brave-api-key-required-dialog';
import { TavilyApiKeyRequiredDialog } from './tavily-api-key-required-dialog';
import { ProviderApiKeyRequiredDialog } from '../provider-api-key-required-dialog';
import { RateLimitDialog, MAX_ROWS_NON_BYOK } from '../rate-limit-dialog';
import { AI_PROVIDER_CONFIGS } from '../ai-provider-selector';
import { createFalconColumn } from '@/lib/data-grid/falcon-actions';
import { createEagleColumn } from '@/lib/data-grid/eagle-actions';
import { createHawkColumn } from '@/lib/data-grid/hawk-actions';
import { submitEnrichmentJob, type RowData } from '@/lib/aws-enrichment-client';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ConditionalFormulaBuilder } from '../conditional/conditional-formula-builder';
import { evaluateConditionOnRows, validateConditionalFormula } from '@/lib/conditional/evaluate-condition';
import type { ListColumn } from '@/db/schema';
import { AiProviderSelector, type AIProvider } from '../ai-provider-selector';
import { InsufficientCreditsDialog } from '../insufficient-credits-dialog';
import { checkEnrichmentCredits, reserveEnrichmentCredits, type CreditCheckResult } from '@/lib/credits/enrichment-credits';
import { requiresCredits } from '@/lib/credits/credit-costs';

interface ColumnOption {
  key: string;
  label: string;
  excelRef: string;
}

interface RavenResearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  columns: ColumnOption[];
  availableColumns: ListColumn[]; // Full column data for conditional evaluation
  rows: Array<{ id: string } & Record<string, any>>;
  onResearchComplete?: () => void;
  onSwitchToScrapeAnswer?: () => void;
}

// Extract referenced columns from prompt template
function extractReferencedColumns(prompt: string): string[] {
  const regex = /\{\{([^}]+)\}\}/g;
  const matches = [];
  let match;
  
  while ((match = regex.exec(prompt)) !== null) {
    const columnName = match[1].trim();
    matches.push(columnName);
  }
  
  return [...new Set(matches)]; // Remove duplicates
}

export function RavenResearchDialog({
  open,
  onOpenChange,
  listId,
  columns,
  availableColumns,
  rows,
  onResearchComplete,
  onSwitchToScrapeAnswer,
}: RavenResearchDialogProps) {
  const [columnName, setColumnName] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');

  // Search engine selection - Tavily (Hawk) or Brave+Crawl4AI (Eagle)
  type SearchEngine = 'tavily' | 'brave';
  const [searchEngine, setSearchEngine] = useState<SearchEngine>('tavily');

  // AI provider and model selection - default to OpenAI (routed via Azure)
  const [aiProvider, setAiProvider] = useState<AIProvider>('openai');
  const [useBYOK, setUseBYOK] = useState(true);
  const [reasoningModel, setReasoningModel] = useState('gpt-5.2');
  const [scrapingModel, setScrapingModel] = useState('gpt-4.1-nano');
  
  // Handler for provider change with BYOK flag
  const handleProviderChange = (provider: AIProvider, byok: boolean) => {
    setAiProvider(provider);
    setUseBYOK(byok);
  };
  
  // Conditional runs state
  const [conditionalEnabled, setConditionalEnabled] = useState(false);
  const [conditionalFormula, setConditionalFormula] = useState('');
  const [showConditional, setShowConditional] = useState(false);
  
  // API key required dialog states
  const [showBraveApiKeyDialog, setShowBraveApiKeyDialog] = useState(false);
  const [showTavilyApiKeyDialog, setShowTavilyApiKeyDialog] = useState(false);
  const [isCheckingApiKey, setIsCheckingApiKey] = useState(false);
  
  // Provider API key required dialog state (for BYOK)
  const [showProviderApiKeyDialog, setShowProviderApiKeyDialog] = useState(false);
  
  // Rate limit dialog state (for non-BYOK with too many rows)
  const [showRateLimitDialog, setShowRateLimitDialog] = useState(false);

  // Credit check state
  const [showInsufficientCreditsDialog, setShowInsufficientCreditsDialog] = useState(false);
  const [creditCheckResult, setCreditCheckResult] = useState<CreditCheckResult | null>(null);
  
  // Reset form when dialog opens/closes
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

  // Parse referenced columns from the prompt
  const referencedColumns = useMemo(() => {
    return extractReferencedColumns(aiPrompt);
  }, [aiPrompt]);

  const getBaseRefName = useCallback((refName: string) => {
    return refName.split('.')[0]?.trim() ?? '';
  }, []);

  // Map column names to keys for the API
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

  // Check if all referenced columns exist
  const allColumnsValid = useMemo(() => {
    return referencedColumns.every(refName => 
      columns.some(col => col.label === getBaseRefName(refName))
    );
  }, [referencedColumns, columns, getBaseRefName]);

  // Only consider conditional formula valid after full validation
  const isConditionalValid = useMemo(() => {
    if (!conditionalEnabled || !conditionalFormula.trim()) return false;
    const res = validateConditionalFormula(conditionalFormula, availableColumns);
    return res.isValid;
  }, [conditionalEnabled, conditionalFormula, availableColumns]);

  // Filter rows based on conditional formula
  const filteredRowsForConditional = useMemo(() => {
    // If conditional is disabled or formula empty or invalid, don't evaluate yet
    if (!conditionalEnabled || !conditionalFormula.trim() || !isConditionalValid) {
      return rows;
    }
    
    const rowsWithData = rows.map((row, index) => ({
      id: row.id,
      data: row.data || {},
      rowIndex: index,
    }));
    
    const evaluation = evaluateConditionOnRows(
      conditionalFormula,
      rowsWithData,
      availableColumns
    );
    
    return evaluation.passedRows.map(r => rows.find(row => row.id === r.id)!).filter(Boolean);
  }, [conditionalEnabled, conditionalFormula, isConditionalValid, rows, availableColumns]);

  // Preview rows for conditional builder (first 10)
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

      // Step 1: Create the column in database
      const taskType = searchEngine === 'tavily' ? 'hawk' : 'eagle';
      const columnResult = searchEngine === 'tavily'
        ? await createHawkColumn(
            listId,
            columnName.trim(),
            aiPrompt.trim(),
            referencedColumns,
            conditionalEnabled ? conditionalFormula : undefined,
            conditionalEnabled,
            {
              provider: aiProvider,
              defaultModel: reasoningModel,
              reasoningModel: reasoningModel,
              useBYOK: useBYOK,
            }
          )
        : await createEagleColumn(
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

      // Step 2: Submit enrichment job to AWS Lambda
      setIsCreating(false);
      setIsProcessing(true);
      
      const totalRows = rows.length;
      const skippedCount = totalRows - actualRowsToProcess.length;
      
      // Prepare row data for AWS Lambda
      const enrichmentRows: RowData[] = actualRowsToProcess.map((row, index) => ({
        rowId: row.id,
        rowIndex: index,
        data: row.data || {},
      }));

      console.log('🔍 [RAVEN AWS] Submitting job to AWS Lambda:', {
        listId,
        rowCount: enrichmentRows.length,
        columnKey: newColumnKey,
        sourceColumns: sourceColumnMapping,
      });

      // Submit job to AWS Lambda
      const jobResponse = await submitEnrichmentJob({
        listId,
        rows: enrichmentRows,
        prompt: aiPrompt.trim(),
        taskType: taskType,
        columnKey: newColumnKey,
        sourceColumns: sourceColumnMapping,
        aiProvider: aiProvider,
        defaultModel: reasoningModel,
        reasoningModel: reasoningModel,
        fastModel: searchEngine === 'tavily' ? reasoningModel : scrapingModel,
        useBYOK: useBYOK,
      });

      console.log('🔍 [RAVEN AWS] Job submitted:', jobResponse);

      // Show success toast
      const successMessage = skippedCount > 0
        ? `Processing ${actualRowsToProcess.length} rows (${skippedCount} skipped).`
        : `Processing ${actualRowsToProcess.length} rows.`;

      const loadingToastId = toast.loading(successMessage);
      setTimeout(() => toast.dismiss(loadingToastId), 3000);

      // Dispatch event with jobId for grid to connect WebSocket
      window.dispatchEvent(new CustomEvent('enrichment:jobSubmitted', {
        detail: {
          jobId: jobResponse.jobId,
          websocketUrl: jobResponse.websocketUrl,
          listId,
          columnKey: newColumnKey,
          rowCount: actualRowsToProcess.length,
          taskType: taskType,
        }
      }));

      // Call completion callback
      if (onResearchComplete) {
        onResearchComplete();
      }

      // Close dialog
      onOpenChange(false);

    } catch (error) {
      console.error('Research error:', error);
      setError(error instanceof Error ? error.message : 'Research failed');
      toast.error(error instanceof Error ? error.message : 'Research failed');
    } finally {
      setIsCreating(false);
      setIsProcessing(false);
    }
  }, [columnName, aiPrompt, listId, referencedColumns, sourceColumnMapping, rows, onResearchComplete, onOpenChange, conditionalEnabled, conditionalFormula, filteredRowsForConditional, aiProvider, reasoningModel, scrapingModel, useBYOK, searchEngine]);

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

    // Check for search engine API key before proceeding
    try {
      setIsCheckingApiKey(true);
      if (searchEngine === 'tavily') {
        const hasTavilyKey = await hasApiKey('tavily');
        setIsCheckingApiKey(false);
        if (!hasTavilyKey) {
          setShowTavilyApiKeyDialog(true);
          return;
        }
      } else {
        const hasBraveKey = await hasApiKey('brave');
        setIsCheckingApiKey(false);
        if (!hasBraveKey) {
          setShowBraveApiKeyDialog(true);
          return;
        }
      }
    } catch (error) {
      console.error('Error checking search API key:', error);
      setIsCheckingApiKey(false);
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
    const taskType = searchEngine === 'tavily' ? 'hawk' : 'eagle';
    if (requiresCredits(taskType)) {
      const rowCount = filteredRowsForConditional.length;
      const creditResult = await checkEnrichmentCredits(taskType, rowCount);
      if (!creditResult.canAfford) {
        setCreditCheckResult(creditResult);
        setShowInsufficientCreditsDialog(true);
        return;
      }
      // Reserve credits before submission
      const reservation = await reserveEnrichmentCredits(taskType, rowCount, `pending_${Date.now()}`, listId, columnName.trim());
      if (!reservation.success) {
        setError(reservation.error || 'Failed to reserve credits');
        return;
      }
    }

    // All checks passed, execute submission
    await executeSubmission();
  }, [columnName, aiPrompt, allColumnsValid, useBYOK, rows.length, aiProvider, filteredRowsForConditional.length, executeSubmission, searchEngine, listId]);

  const handleSubmitLegacy = useCallback(async () => {
    // This is kept for reference but no longer used
    try {
      // Legacy code removed - using executeSubmission instead
    } catch (error) {
      console.error('Legacy submit error:', error);
    }
  }, []);

  // Handle switching to Scrape & Answer
  const handleSwitchToScrapeAnswer = useCallback(() => {
    setShowBraveApiKeyDialog(false);
    onOpenChange(false);
    if (onSwitchToScrapeAnswer) {
      onSwitchToScrapeAnswer();
    }
  }, [onOpenChange, onSwitchToScrapeAnswer]);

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
            <BrainCircuit size={20} />
            AI Research Column
          </DialogTitle>
          <DialogDescription>
            Create an AI-powered research column that answers questions about your data.
            Use {`{{column names}}`} to reference existing columns.
          </DialogDescription>
        </DialogHeader>

        {/* Two Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Column - Main Inputs (1/2 width) */}
          <div className="space-y-6">
            {/* Column Name Input */}
            <div className="space-y-2">
              <Label htmlFor="column-name">Column Name</Label>
              <Input
                id="column-name"
                value={columnName}
                onChange={e => setColumnName(e.target.value)}
                placeholder="e.g., Hiring Status, Business Type, Funding Stage"
                disabled={isCreating || isProcessing}
              />
            </div>

            {/* AI Prompt Input with column autocomplete */}
            <AiPromptInput
              value={aiPrompt}
              onChange={setAiPrompt}
              columns={columns}
              sampleRows={promptSampleRows}
              onGenerate={async () => {}} // Not used for research
              isGenerating={false}
              error={error}
              label="Research Prompt"
              placeholder="Enter your research question using {{column names}} to reference data (e.g., Is {{Company Name}} currently hiring? Check their website {{Domain}} for open positions)"
              showGenerateButton={false}
            />

            {/* Show referenced columns */}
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

          {/* Right Column - Configuration (1/2 width) */}
          <div className="space-y-6">
            {/* Search Engine Selection */}
            <div className="space-y-2">
              <Label>AI Research Agent will use</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSearchEngine('tavily')}
                  className={`px-3 py-2 text-sm rounded-md border transition-colors ${
                    searchEngine === 'tavily'
                      ? 'border-primary bg-primary/10 text-primary font-medium'
                      : 'border-border bg-background text-muted-foreground hover:bg-muted'
                  }`}
                  disabled={isCreating || isProcessing}
                >
                  Tavily
                </button>
                <button
                  type="button"
                  onClick={() => setSearchEngine('brave')}
                  className={`px-3 py-2 text-sm rounded-md border transition-colors ${
                    searchEngine === 'brave'
                      ? 'border-primary bg-primary/10 text-primary font-medium'
                      : 'border-border bg-background text-muted-foreground hover:bg-muted'
                  }`}
                  disabled={isCreating || isProcessing}
                >
                  Brave + Crawl4AI
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                {searchEngine === 'tavily'
                  ? 'Tavily handles both search and content extraction in one API.'
                  : 'Uses Brave Search for discovery and Crawl4AI for page scraping.'}
              </p>
            </div>

            {/* AI Provider and Model Selection */}
            <AiProviderSelector
              provider={aiProvider}
              useBYOK={useBYOK}
              reasoningModel={reasoningModel}
              scrapingModel={scrapingModel}
              onProviderChange={handleProviderChange}
              onReasoningModelChange={setReasoningModel}
              onScrapingModelChange={setScrapingModel}
              label="AI Provider & Models"
              showScrapingModel={searchEngine === 'brave'}
            />

            {/* Conditional Runs Section */}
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
                Running Research...
              </>
            ) : (
              <>
                <BrainCircuit size={16} className="mr-2" />
                Create & Research
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* Tavily API Key Required Dialog */}
      <TavilyApiKeyRequiredDialog
        open={showTavilyApiKeyDialog}
        onOpenChange={setShowTavilyApiKeyDialog}
        onSwitchToBrave={() => {
          setShowTavilyApiKeyDialog(false);
          setSearchEngine('brave');
        }}
      />

      {/* Brave API Key Required Dialog */}
      <BraveApiKeyRequiredDialog
        open={showBraveApiKeyDialog}
        onOpenChange={setShowBraveApiKeyDialog}
        onSwitchToScrapeAnswer={handleSwitchToScrapeAnswer}
      />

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
            const taskType = searchEngine === 'tavily' ? 'hawk' : 'eagle';
            const reservation = await reserveEnrichmentCredits(taskType, rowCount, `partial_${Date.now()}`, listId, columnName.trim());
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
