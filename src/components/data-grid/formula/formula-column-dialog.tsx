'use client';

import { useState, useCallback, useEffect } from 'react';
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
import { FormulaInput } from './formula-input';
import { FormulaPreview } from './formula-preview';
import { AiPromptInput } from './ai-prompt-input';
import { Loader2, SquareFunctionIcon } from 'lucide-react';
import { validateFormulaExpression } from '@/lib/formula';
import { generateFormula } from '@/lib/formula/ai-generation';

interface ColumnOption {
  key: string;
  label: string;
  excelRef: string;
}

interface PreviewRow {
  rowIndex: number;
  value: any;
  error?: string;
}

interface FormulaColumnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  columns: ColumnOption[];
  onCreateColumn: (columnName: string, formula: string) => Promise<void>;
  previewRows?: Array<{ id: string } & Record<string, any>>;
}

export function FormulaColumnDialog({
  open,
  onOpenChange,
  listId,
  columns,
  onCreateColumn,
  previewRows = [],
}: FormulaColumnDialogProps) {
  const [columnName, setColumnName] = useState('');
  const [formula, setFormula] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [isCalculatingPreview, setIsCalculatingPreview] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [aiError, setAiError] = useState('');
  const [previewData, setPreviewData] = useState<PreviewRow[]>([]);
  const [isPreviewReady, setIsPreviewReady] = useState(false);
  const [hasPreview, setHasPreview] = useState(false);
  const hfRef = (globalThis as any).__aps_hf_ref ?? { current: null as any };
  (globalThis as any).__aps_hf_ref = hfRef;

  // Reset form when dialog opens/closes
  useEffect(() => {
    if (open) {
      setColumnName('');
      setFormula('');
      setAiPrompt('');
      setValidationError('');
      setAiError('');
      setPreviewData([]);
      setIsPreviewReady(false);
      setHasPreview(false);
    }
  }, [open]);

  // On open, build a small HF instance and populate top 10 rows in the background
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const prepare = async () => {
      try {
        if (!hfRef.current) {
          console.log('[FormulaDialog] Preparing HyperFormula preview engine...');
          const mod = await import('hyperformula');
          const { HyperFormula } = mod as any;
          hfRef.current = HyperFormula.buildEmpty({
            licenseKey: 'gpl-v3',
            useArrayArithmetic: true,
          });
          const sheetName = 'preview';
          const addedName = hfRef.current.addSheet(sheetName);
          const sheetId = hfRef.current.getSheetId(addedName);
          if (sheetId == null) return;

          // Build 2D array for top 10 rows from previewRows using column order
          const ordered = [...columns].map(c => c.key);
          console.log(
            '[FormulaDialog] Initial columns for preview (order -> key -> label):',
            columns.map((c, i) => ({ index: i, key: c.key, label: c.label })),
          );
          console.log('[FormulaDialog] Preview rows length:', previewRows?.length ?? 0);
          if ((previewRows?.length ?? 0) > 0) {
            console.log('[FormulaDialog] Preview row[0] sample:', previewRows[0]);
          }
          const sanitize = (v: any) => {
            if (v === null || v === undefined) return '';
            const t = typeof v;
            if (t === 'string' || t === 'number' || t === 'boolean') return v;
            if (v instanceof Date) return v.toISOString();
            // objects/arrays -> stringify for preview
            try {
              return JSON.stringify(v);
            } catch {
              return String(v);
            }
          };
          const tableData = (previewRows || [])
            .slice(0, 10)
            .map(row => ordered.map(k => sanitize((row as any)[k])));
          hfRef.current.setCellContents({ sheet: sheetId, row: 0, col: 0 }, tableData);
          console.log('[FormulaDialog] Preview sheet populated', {
            rowsLoaded: tableData.length,
            colsLoaded: ordered.length,
            sampleRow0: tableData[0],
          });
          try {
            const dims = hfRef.current.getSheetDimensions(sheetId);
            console.log('[FormulaDialog] Sheet dimensions after populate:', dims);
          } catch (e) {
            console.warn('[FormulaDialog] Could not read sheet dimensions after populate', e);
          }
        }
        if (!cancelled) setIsPreviewReady(true);
      } catch {
        // ignore
      }
    };
    // schedule after paint
    const id = setTimeout(prepare, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [open, columns, previewRows]);

  // Handle AI formula generation
  const handleAiGenerate = useCallback(async () => {
    if (!aiPrompt.trim()) return;

    try {
      setIsGeneratingAi(true);
      setAiError('');

      // Prepare column info for AI
      const columnInfo = columns.map(col => ({
        key: col.key,
        label: col.label,
        type: 'string', // TODO: Get actual column types from schema
        excelRef: col.excelRef,
      }));

      const result = await generateFormula({
        prompt: aiPrompt,
        columns: columnInfo,
        sampleData: previewRows.slice(0, 10), // Include up to 10 rows of sample data
      });

      if (result.success && result.formula) {
        setFormula(result.formula);
        setAiError('');
        // Clear AI prompt after successful generation
        setAiPrompt('');
      } else {
        setAiError(result.error || 'Failed to generate formula');
      }
    } catch (error) {
      console.error('AI generation error:', error);
      setAiError('Failed to generate formula. Please try again.');
    } finally {
      setIsGeneratingAi(false);
    }
  }, [aiPrompt, columns]);

  const handlePreview = useCallback(async () => {
    if (!formula.trim()) return;
    try {
      setIsValidating(true);
      setIsCalculatingPreview(true);
      setHasPreview(true);
      // lightweight client validation: leading '=', parentheses balance
      const expr = formula.startsWith('=') ? formula : `=${formula}`;
      console.log('[FormulaDialog] Preview clicked with expr:', expr);
      let balance = 0;
      for (const ch of expr) {
        if (ch === '(') balance++;
        if (ch === ')') balance--;
        if (balance < 0) break;
      }
      console.log('[FormulaDialog] Parentheses balance after scan:', balance);
      if (balance !== 0) {
        setValidationError('Unbalanced parentheses');
        setPreviewData([]);
        return;
      }
      setValidationError('');

      // Use small HF instance for preview across top 10 rows
      const mod = hfRef.current ? null : await import('hyperformula');
      if (!hfRef.current && mod) {
        const { HyperFormula } = mod as any;
        hfRef.current = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3', useArrayArithmetic: true });
        const addedName = hfRef.current.addSheet('preview');
        const sheetId = hfRef.current.getSheetId(addedName);
        if (sheetId != null) {
          const ordered = [...columns].map(c => c.key);
          console.log('[FormulaDialog] On-demand engine build, columns:', columns);
          console.log(
            '[FormulaDialog] On-demand engine build, previewRows length:',
            previewRows?.length ?? 0,
          );
          const tableData = (previewRows || [])
            .slice(0, 10)
            .map(row => ordered.map(k => (row as any)[k] ?? ''));
          hfRef.current.setCellContents({ sheet: sheetId, row: 0, col: 0 }, tableData);
          console.log('[FormulaDialog] Preview engine built on-demand and populated', {
            rowsLoaded: tableData.length,
            colsLoaded: ordered.length,
          });
        }
      }

      const sheetId = hfRef.current?.getSheetId('preview');
      if (sheetId == null) {
        setValidationError('Preview engine not ready');
        setPreviewData([]);
        console.warn('[FormulaDialog] Preview engine not ready');
        return;
      }
      // Always refresh preview sheet contents to ensure data is present
      {
        const ordered = [...columns].map(c => c.key);
        const sanitize = (v: any) => {
          if (v === null || v === undefined) return '';
          const t = typeof v;
          if (t === 'string' || t === 'number' || t === 'boolean') return v;
          if (v instanceof Date) return v.toISOString();
          try {
            return JSON.stringify(v);
          } catch {
            return String(v);
          }
        };
        const tableData = (previewRows || [])
          .slice(0, 10)
          .map(row => ordered.map(k => sanitize((row as any)[k])));
        hfRef.current.setCellContents({ sheet: sheetId, row: 0, col: 0 }, tableData);
        console.log('[FormulaDialog] Preview sheet refreshed before evaluation', {
          rowsLoaded: tableData.length,
          colsLoaded: ordered.length,
          sampleRow1: tableData[1],
        });
        try {
          const dims2 = hfRef.current.getSheetDimensions(sheetId);
          console.log('[FormulaDialog] Sheet dimensions after refresh:', dims2);
        } catch {}
      }
      try {
        const dims = hfRef.current.getSheetDimensions(sheetId);
        console.log('[FormulaDialog] Sheet dimensions before evaluation:', dims);
      } catch (e) {
        console.warn('[FormulaDialog] Could not read sheet dimensions before evaluation', e);
      }

      // Replace {{Header}} with letters using visible labels
      const headerRegex = /\{\{([^}]+)\}\}/g;
      const nameToLetter = new Map<string, string>();
      // Build letters from column order
      const letterForIndex = (i: number) => {
        let n = i,
          res = '';
        while (n >= 0) {
          res = String.fromCharCode((n % 26) + 65) + res;
          n = Math.floor(n / 26) - 1;
        }
        return res;
      };
      columns.forEach((c, i) => nameToLetter.set(c.label, letterForIndex(i)));
      console.log(
        '[FormulaDialog] Available headers -> letters:',
        Array.from(nameToLetter.entries()),
      );
      const unknownHeaders: string[] = [];
      const parsed = expr.replace(headerRegex, (m, raw) => {
        const name = String(raw).trim();
        const letter = nameToLetter.get(name);
        if (!letter) {
          unknownHeaders.push(name);
          console.warn(
            '[FormulaDialog] Unknown header in formula:',
            name,
            'Available:',
            Array.from(nameToLetter.keys()),
          );
          return m;
        }
        console.log('[FormulaDialog] Header replaced:', name, '->', letter);
        return letter;
      });
      if (unknownHeaders.length > 0) {
        const msg = `Unknown column header(s): ${unknownHeaders.join(', ')}`;
        setValidationError(msg);
        setPreviewData([]);
        console.warn('[FormulaDialog] Aborting preview due to unknown headers:', unknownHeaders);
        return;
      }
      // HyperFormula-backed validation (runs only after simple checks passed)
      try {
        const isValid = hfRef.current.validateFormula(parsed);
        if (!isValid) {
          setValidationError('Invalid formula syntax');
          setPreviewData([]);
          console.warn('[FormulaDialog] Aborting preview due to HF validation failure');
          return;
        }
      } catch (e) {
        setValidationError('Invalid formula');
        setPreviewData([]);
        console.warn('[FormulaDialog] Aborting preview due to HF validation error', e);
        return;
      }
      // Clear any previous validation message before evaluation
      setValidationError('');
      console.log('[FormulaDialog] Parsed formula after header replacement:', parsed);

      const results: PreviewRow[] = [];
      const rowCount = Math.min(10, previewRows.length);
      console.log('[FormulaDialog] Evaluating rows:', rowCount);

      // Build allowed column letters set based on current columns
      const allowedLetters = new Set<string>();
      for (let idx = 0; idx < columns.length; idx++) {
        allowedLetters.add(
          (() => {
            let n = idx,
              res = '';
            while (n >= 0) {
              res = String.fromCharCode((n % 26) + 65) + res;
              n = Math.floor(n / 26) - 1;
            }
            return res;
          })(),
        );
      }
      const maxLetterLen = Math.max(1, ...Array.from(allowedLetters).map(s => s.length));
      const singleColRegex = new RegExp(`\\b([A-Z]{1,${maxLetterLen}})\\b`, 'g');
      console.log('[FormulaDialog] Allowed column letters:', Array.from(allowedLetters));

      for (let i = 0; i < rowCount; i++) {
        try {
          // Adapt per-row: X -> X{i+1}, X:Y -> X{i+1}:Y{i+1}; keep X:X
          const originalForRow = parsed;
          const replacedRangesForDebug: Array<{ from: string; to: string }> = [];
          const replacedSinglesForDebug: Array<{ col: string; to: string }> = [];

          let rowFormula = originalForRow.replace(/\b([A-Z]+):([A-Z]+)\b/g, (m, s, e) => {
            if (allowedLetters.has(s) && allowedLetters.has(e)) {
              const replacement = s === e ? `${s}${i + 1}` : `${s}${i + 1}:${e}${i + 1}`;
              if (i === 0) replacedRangesForDebug.push({ from: `${s}:${e}`, to: replacement });
              return replacement;
            }
            return m;
          });

          rowFormula = rowFormula.replace(singleColRegex, (m, col) => {
            if (allowedLetters.has(col)) {
              const replacement = `${col}${i + 1}`;
              if (i === 0) replacedSinglesForDebug.push({ col, to: replacement });
              return replacement;
            }
            return m;
          });

          if (i === 0) {
            console.debug('[FormulaDialog] Row 1 replacements (ranges):', replacedRangesForDebug);
            console.debug('[FormulaDialog] Row 1 replacements (singles):', replacedSinglesForDebug);
          }

          console.debug('[FormulaDialog] Row', i + 1, 'rowFormula:', rowFormula);
          const val = hfRef.current.calculateFormula(rowFormula, sheetId);
          console.debug('[FormulaDialog] Row', i + 1, 'raw value:', val);
          results.push({ rowIndex: i, value: val });
        } catch (e: any) {
          console.warn('[FormulaDialog] Row evaluation error', { row: i + 1, error: e?.message });
          results.push({ rowIndex: i, value: '', error: e?.message || 'Error' });
        }
      }
      setPreviewData(results);
      console.log('[FormulaDialog] Preview results ready', results);
    } finally {
      setIsValidating(false);
      setIsCalculatingPreview(false);
    }
  }, [formula, columns, previewRows]);

  const handleSubmit = useCallback(async () => {
    if (!columnName.trim() || !formula.trim() || validationError) {
      return;
    }

    try {
      setIsCreating(true);
      await onCreateColumn(columnName.trim(), formula.trim());
      onOpenChange(false);
    } catch (error) {
      console.error('Failed to create formula column:', error);
      // TODO: Show error toast/message
    } finally {
      setIsCreating(false);
    }
  }, [columnName, formula, validationError, onCreateColumn, onOpenChange]);

  const canSubmit =
    columnName.trim() && formula.trim() && !validationError && !isValidating && !isGeneratingAi;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] max-w-[calc(100%-2rem)] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SquareFunctionIcon size={20} />
            Create Formula Column
          </DialogTitle>
          <DialogDescription>
            Create a calculated column using Excel-like formulas. Values will be automatically
            calculated and stored.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-6">
            {/* Column Name Input */}
            <div className="space-y-2">
              <Label htmlFor="column-name">Column Name</Label>
              <Input
                id="column-name"
                value={columnName}
                onChange={e => setColumnName(e.target.value)}
                placeholder="Enter column name (e.g., Total, Status, Score)"
              />
            </div>

            {/* AI Prompt Input */}
            <AiPromptInput
              value={aiPrompt}
              onChange={setAiPrompt}
              columns={columns}
              sampleRows={previewRows}
              onGenerate={handleAiGenerate}
              isGenerating={isGeneratingAi}
              error={aiError}
            />

            {/* Formula Input with Column Autocomplete */}
            <FormulaInput
              value={formula}
              onChange={setFormula}
              columns={columns}
              error={validationError}
            />
          </div>

          <div className="space-y-3">
            {hasPreview ? (
              <FormulaPreview
                formula={formula}
                previewData={previewData}
                isCalculating={isCalculatingPreview}
                error={validationError}
                previewRows={previewRows}
                columns={columns}
              />
            ) : (
              <div className="border-muted bg-muted/30 text-muted-foreground rounded-md border p-4">
                <div className="mb-2 font-medium">Example prompts</div>
                <ul className="list-inside list-disc space-y-1 text-sm">
                  <li
                    className="hover:text-foreground cursor-pointer"
                    onClick={() =>
                      setAiPrompt(
                        `Get the first name from {{name}}, remove all special characters, and add "Hey" to the beginning`,
                      )
                    }
                  >
                    Get the first name from {'{{name}}'}, strip special characters, and prepend Hey
                  </li>
                  <li
                    className="hover:text-foreground cursor-pointer"
                    onClick={() =>
                      setAiPrompt(`If {{email}} contains "gmail.com" then "Personal" else "Work"`)
                    }
                  >
                    Tag email type from {'{{email}}'}
                  </li>
                  <li
                    className="hover:text-foreground cursor-pointer"
                    onClick={() =>
                      setAiPrompt(`Combine {{first_name}} and {{last_name}} into a full name`)
                    }
                  >
                    Build full name from {'{{first_name}}'} and {'{{last_name}}'}
                  </li>
                  <li
                    className="hover:text-foreground cursor-pointer"
                    onClick={() => setAiPrompt(`Extract domain from {{organization/website_url}}`)}
                  >
                    Extract domain from {'{{organization/website_url}}'}
                  </li>
                </ul>
                <div className="mt-3 text-xs">
                  Click an example to insert it into the AI prompt.
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isCreating || isGeneratingAi}
          >
            Cancel
          </Button>
          <Button
            variant="outline"
            onClick={handlePreview}
            disabled={isCalculatingPreview || isGeneratingAi}
          >
            {isCalculatingPreview ? (
              <>
                <Loader2 size={16} className="mr-2 animate-spin" />
                Previewing...
              </>
            ) : (
              'Preview'
            )}
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit || isCreating}>
            {isCreating ? (
              <>
                <Loader2 size={16} className="mr-2 animate-spin" />
                Creating Column...
              </>
            ) : (
              'Create Column'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
