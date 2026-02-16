'use client';

import { useMemo, useState, useCallback, useEffect } from 'react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, Info, CheckCircle2, XCircle, Eye, RefreshCw } from 'lucide-react';
import { evaluateConditionOnRows, validateConditionalFormula } from '@/lib/conditional/evaluate-condition';
import { FormulaInput } from '../formula/formula-input';
import { AiPromptInput } from '../formula/ai-prompt-input';
import { generateFormula } from '@/lib/formula/ai-generation';
import type { ListColumn } from '@/db/schema';

// Utility to convert column index to Excel letter
function numberToColumnLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

interface ConditionalFormulaBuilderProps {
  formula: string;
  onFormulaChange: (formula: string) => void;
  availableColumns: ListColumn[];
  previewRows: Array<{ id: string; data: Record<string, any>; rowIndex?: number }>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ConditionalFormulaBuilder({
  formula,
  onFormulaChange,
  availableColumns,
  previewRows = [],
  open = false,
  onOpenChange,
}: ConditionalFormulaBuilderProps) {
  const [localFormula, setLocalFormula] = useState(formula);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState('');
  const [shouldPreview, setShouldPreview] = useState(false);
  const [previewTrigger, setPreviewTrigger] = useState(0);

  // Sync local state with prop
  useEffect(() => {
    setLocalFormula(formula);
  }, [formula]);

  // Validate formula
  const validation = useMemo(() => {
    console.log('[ConditionalFormulaBuilder] Validating formula', { 
      localFormula, 
      columnsCount: availableColumns.length 
    });
    
    if (!localFormula || !localFormula.trim()) {
      console.log('[ConditionalFormulaBuilder] Empty formula, skipping validation');
      return { isValid: true };
    }
    
    const result = validateConditionalFormula(localFormula, availableColumns);
    console.log('[ConditionalFormulaBuilder] Validation result', result);
    return result;
  }, [localFormula, availableColumns]);

  // Evaluate on preview rows - only when preview button is clicked
  const evaluation = useMemo(() => {
    // Only evaluate if user clicked preview button
    if (!shouldPreview) {
      return null;
    }
    
    console.log('[ConditionalFormulaBuilder] Evaluating formula on preview rows', {
      hasFormula: !!localFormula,
      isValid: validation.isValid,
      previewRowCount: previewRows.length
    });
    
    if (!localFormula || !localFormula.trim() || !validation.isValid) {
      console.log('[ConditionalFormulaBuilder] Skipping evaluation (empty or invalid)');
      return null;
    }
    
    const result = evaluateConditionOnRows(localFormula, previewRows, availableColumns);
    console.log('[ConditionalFormulaBuilder] Evaluation result', {
      passedCount: result.passedCount,
      skippedCount: result.skippedCount,
      errorCount: result.errors.length
    });
    return result;
  }, [previewTrigger, shouldPreview, localFormula, previewRows, availableColumns, validation.isValid]);

  // Handle formula change
  const handleFormulaChange = (value: string) => {
    console.log('[ConditionalFormulaBuilder] Formula changed', { newValue: value });
    setLocalFormula(value);
    onFormulaChange(value);
    setShouldPreview(false); // Reset preview when formula changes
  };

  // Handle preview button click
  const handlePreview = () => {
    if (localFormula) {
      setShouldPreview(true);
      setPreviewTrigger((n) => n + 1); // force re-evaluation on each click
    }
  };

  // Handle column insertion at cursor position
  const handleColumnInsert = (columnName: string) => {
    const textarea = document.getElementById('conditional-formula') as HTMLTextAreaElement;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = localFormula || '';
    const before = text.substring(0, start);
    const after = text.substring(end);
    const newFormula = `${before}{{${columnName}}}${after}`;

    handleFormulaChange(newFormula);

    // Set cursor position after inserted text
    setTimeout(() => {
      textarea.focus();
      const newPosition = start + columnName.length + 4; // 4 for {{ and }}
      textarea.setSelectionRange(newPosition, newPosition);
    }, 0);
  };

  // Map columns to format expected by formula input
  const columnOptions = useMemo(() => {
    return availableColumns
      .sort((a, b) => a.order - b.order)
      .map((col, index) => {
        const letter = numberToColumnLetter(index);
        return {
          key: col.key,
          label: col.name,
          excelRef: letter,
        };
      });
  }, [availableColumns]);

  // Handle AI formula generation
  const handleAiGenerate = useCallback(async () => {
    if (!aiPrompt.trim()) return;

    try {
      setIsGeneratingAi(true);
      setAiError('');

      const result = await generateFormula({
        prompt: `Generate a conditional formula that returns a boolean and is valid for Excel/HyperFormula. The formula must ultimately evaluate to TRUE() or FALSE(), and you must use the TRUE() and FALSE() functions with parentheses (do NOT use bare TRUE or FALSE literals). Use commas as argument separators. User request: ${aiPrompt}`,
        columns: columnOptions.map(col => ({
          key: col.key,
          label: col.label,
          type: 'string',
          excelRef: col.excelRef,
        })),
        sampleData: previewRows,
      });

      if (result.success && result.formula) {
        onFormulaChange(result.formula);
        setAiError('');
        setAiPrompt('');
        setShouldPreview(false); // Reset preview when AI generates new formula
      } else {
        setAiError(result.error || 'Failed to generate formula');
      }
    } catch (error) {
      console.error('AI generation error:', error);
      setAiError('Failed to generate formula. Please try again.');
    } finally {
      setIsGeneratingAi(false);
    }
  }, [aiPrompt, columnOptions, previewRows, onFormulaChange]);

  const promptSampleRows = useMemo(() => {
    return previewRows.map((r) => r.data);
  }, [previewRows]);

  return (
    <div className="space-y-4">
      {/* AI Prompt Input */}
      <AiPromptInput
        value={aiPrompt}
        onChange={setAiPrompt}
        columns={columnOptions}
        sampleRows={promptSampleRows}
        onGenerate={handleAiGenerate}
        isGenerating={isGeneratingAi}
        error={aiError}
        label="AI Assistant (Optional)"
        placeholder="Describe your condition (e.g., Only run for companies with revenue over $1M in the SaaS industry)"
        generateButtonText="Generate Condition"
        generatingText="Generating..."
      />

      {/* Formula Input with Column Autocomplete */}
      <FormulaInput
        value={localFormula}
        onChange={handleFormulaChange}
        columns={columnOptions}
        label="Condition Formula"
        placeholder={`e.g., ={{Email}} <> "", =AND({{Revenue}} > 1000000, {{Industry}} = "SaaS")`}
        error={shouldPreview ? validation.error : undefined}
      />

      {/* Help Text */}
      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription className="text-xs">
          <strong>Examples:</strong>
          <ul className="list-disc list-inside mt-1 space-y-0.5">
            <li>
              <code>{`={{Email}} <> ""`}</code> - Has email
            </li>
            <li>
              <code>{`={{Revenue}} > 1000000`}</code> - Revenue over $1M
            </li>
            <li>
              <code>{`=AND({{Score}} > 80, {{Industry}} = "SaaS")`}</code> - Multiple conditions
            </li>
          </ul>
        </AlertDescription>
      </Alert>

      {/* Validation Error (only after preview requested) */}
      {shouldPreview && !validation.isValid && validation.error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-sm">{validation.error}</AlertDescription>
        </Alert>
      )}

      {/* Preview Button */}
      {localFormula && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePreview}
          >
            {shouldPreview ? (
              <>
                <RefreshCw className="h-4 w-4 mr-1.5" />
                Refresh Preview
              </>
            ) : (
              <>
                <Eye className="h-4 w-4 mr-1.5" />
                Preview Condition
              </>
            )}
          </Button>
        </div>
      )}

      {/* Preview Results */}
      {evaluation && validation.isValid && localFormula && (
        <div className="space-y-2 mt-4">
          {/* Stats Summary */}
          <div className="flex items-center gap-3 p-3 bg-muted rounded-md">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <span className="text-sm font-medium">
                {evaluation.passedCount} will run
              </span>
            </div>
            <div className="flex items-center gap-2">
              <XCircle className="h-4 w-4 text-red-600" />
              <span className="text-sm font-medium">
                {evaluation.skippedCount} will skip
              </span>
            </div>
            <div className="text-xs text-muted-foreground ml-auto">
              of {evaluation.totalRows} preview rows
            </div>
          </div>

          {/* Preview Table */}
          {previewRows.length > 0 && (
            <div className="border rounded-md overflow-hidden">
              <div className="max-h-[200px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted sticky top-0">
                    <tr>
                      <th className="text-left p-2 font-medium w-8"></th>
                      {availableColumns.slice(0, 3).map((col) => (
                        <th key={col.id} className="text-left p-2 font-medium">
                          {col.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, 10).map((row, idx) => {
                      const passes = evaluation.passedRows.some((r) => r.id === row.id);
                      return (
                        <tr
                          key={row.id}
                          className={`border-t ${
                            passes ? 'bg-green-50/50' : 'bg-red-50/50'
                          }`}
                        >
                          <td className="p-2 text-center">
                            {passes ? (
                              <CheckCircle2 className="h-4 w-4 text-green-600 inline" />
                            ) : (
                              <XCircle className="h-4 w-4 text-red-600 inline" />
                            )}
                          </td>
                          {availableColumns.slice(0, 3).map((col) => {
                            let value = row.data[col.key];
                            // Extract value from JSONB columns
                            if (
                              typeof value === 'object' &&
                              value !== null &&
                              'value' in value
                            ) {
                              value = value.value;
                            }
                            const displayValue =
                              value === null || value === undefined
                                ? ''
                                : String(value).slice(0, 30);
                            return (
                              <td key={col.id} className="p-2 truncate max-w-[150px]">
                                {displayValue}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Errors */}
          {evaluation.errors.length > 0 && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="text-xs">
                <strong>Evaluation errors:</strong>
                <ul className="list-disc list-inside mt-1">
                  {evaluation.errors.slice(0, 3).map((error, idx) => (
                    <li key={idx}>{error}</li>
                  ))}
                  {evaluation.errors.length > 3 && (
                    <li>...and {evaluation.errors.length - 3} more</li>
                  )}
                </ul>
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}
    </div>
  );
}
