'use client';

import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Sparkles, Loader2, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

interface ColumnOption {
  key: string;
  label: string;
  excelRef: string;
}

interface AiPromptInputProps {
  value: string;
  onChange: (value: string) => void;
  columns: ColumnOption[];
  sampleRows?: Array<Record<string, unknown>>;
  onGenerate: () => Promise<void>;
  isGenerating: boolean;
  error?: string;
  label?: string;
  placeholder?: string;
  generateButtonText?: string;
  generatingText?: string;
  showGenerateButton?: boolean;
}

export function AiPromptInput({
  value,
  onChange,
  columns,
  sampleRows,
  onGenerate,
  isGenerating,
  error,
  label = "AI Assistant",
  placeholder = "Describe what you want to calculate (e.g., Get the first name from {{Full Name}}, remove special characters, and add 'Hey' at the beginning)",
  generateButtonText = "Generate Formula",
  generatingText = "Generating...",
  showGenerateButton = true,
}: AiPromptInputProps) {
  const [autocompleteOpen, setAutocompleteOpen] = useState(false);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [slashPosition, setSlashPosition] = useState(0);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeColumn, setActiveColumn] = useState<ColumnOption | null>(null);
  const [activePath, setActivePath] = useState<string[]>([]);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const portalTarget = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const portals = document.querySelectorAll<HTMLElement>('[data-radix-portal]');
    return portals.length > 0 ? portals[portals.length - 1] : document.body;
  }, [autocompleteOpen]);

  const handleDropdownWheel = useCallback((e: React.WheelEvent) => {
    const target = e.target as HTMLElement | null;
    const sampleScrollEl = target?.closest('[data-sample-scroll="true"]') as HTMLElement | null;
    if (sampleScrollEl && sampleScrollEl.scrollHeight > sampleScrollEl.clientHeight) {
      e.preventDefault();
      sampleScrollEl.scrollTop += e.deltaY;
      return;
    }

    const listEl = dropdownRef.current?.querySelector<HTMLElement>('[data-slot="command-list"]') ?? null;
    if (listEl && listEl.scrollHeight > listEl.clientHeight) {
      e.preventDefault();
      listEl.scrollTop += e.deltaY;
    }
  }, []);

  const unwrapCellValue = useCallback((v: unknown): unknown => {
    if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in (v as Record<string, unknown>)) {
      return unwrapCellValue((v as Record<string, unknown>).value);
    }
    return v;
  }, []);

  const getSampleValueForColumnKey = useCallback((columnKey: string): unknown => {
    if (!sampleRows || sampleRows.length === 0) return undefined;
    for (const row of sampleRows) {
      if (!row) continue;
      const v = unwrapCellValue(row[columnKey]);
      if (v !== null && v !== undefined && v !== '') return v;
    }
    return undefined;
  }, [sampleRows, unwrapCellValue]);

  const getValueAtPath = useCallback((root: unknown, path: string[]): unknown => {
    let current = unwrapCellValue(root);
    for (const segment of path) {
      if (current === null || current === undefined) return undefined;
      if (Array.isArray(current)) {
        const idx = Number(segment);
        if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return undefined;
        current = unwrapCellValue(current[idx]);
        continue;
      }
      if (typeof current === 'object') {
        current = unwrapCellValue((current as Record<string, unknown>)[segment]);
        continue;
      }
      return undefined;
    }
    return current;
  }, [unwrapCellValue]);

  const getSampleValuesForPath = useCallback((columnKey: string, path: string[]): string[] => {
    if (!sampleRows || sampleRows.length === 0) return [];
    const samples: string[] = [];
    for (const row of sampleRows.slice(0, 5)) {
      if (!row) {
        samples.push('');
        continue;
      }
      const root = unwrapCellValue(row[columnKey]);
      const val = path.length > 0 ? getValueAtPath(root, path) : root;
      if (val !== null && val !== undefined) {
        const strVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
        samples.push(strVal.length > 50 ? strVal.slice(0, 47) + '...' : strVal);
      } else {
        samples.push('');
      }
    }
    return samples;
  }, [sampleRows, unwrapCellValue, getValueAtPath]);

  const isExpandableValue = useCallback((v: unknown): boolean => {
    const unwrapped = unwrapCellValue(v);
    if (unwrapped === null || unwrapped === undefined) return false;
    if (Array.isArray(unwrapped)) return unwrapped.length > 0;
    if (typeof unwrapped === 'object') return Object.keys(unwrapped as Record<string, unknown>).length > 0;
    return false;
  }, [unwrapCellValue]);

  const calculateDropdownPosition = useCallback((textBeforeSlash: string) => {
    if (!inputRef.current || !measureRef.current) return { top: 0, left: 0 };

    const input = inputRef.current;
    const measure = measureRef.current;

    // Copy styles to measure element
    const computedStyle = window.getComputedStyle(input);
    measure.style.font = computedStyle.font;
    measure.style.fontSize = computedStyle.fontSize;
    measure.style.fontFamily = computedStyle.fontFamily;
    measure.style.lineHeight = computedStyle.lineHeight;
    measure.style.letterSpacing = computedStyle.letterSpacing;
    measure.style.padding = '0';
    measure.style.border = '0';
    measure.style.whiteSpace = 'pre';

    // Measure text width up to the slash
    measure.textContent = textBeforeSlash;
    const textWidth = measure.offsetWidth;

    // Get input rect (viewport-relative) and padding
    const inputRect = input.getBoundingClientRect();
    const paddingLeft = parseInt(computedStyle.paddingLeft, 10) || 0;
    const lineHeight = parseInt(computedStyle.lineHeight, 10) || 24;

    // Return viewport-relative coordinates for fixed positioning
    return {
      top: inputRect.top + lineHeight + 4, // Position below current line
      left: inputRect.left + Math.min(textWidth + paddingLeft, inputRect.width - 288),
    };
  }, []);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const newValue = e.target.value;
      const selectionStart = e.target.selectionStart || 0;
      setCursorPosition(selectionStart);

      // Determine inline query after the last '/'
      const beforeCursor = newValue.slice(0, selectionStart);
      const lastSlashIndex = beforeCursor.lastIndexOf('/');
      const segment = lastSlashIndex >= 0 ? beforeCursor.slice(lastSlashIndex + 1) : '';
      const hasWhitespace = /\s/.test(segment);

      // Open autocomplete when typing '/' or continuing a segment without whitespace
      if (lastSlashIndex >= 0 && !hasWhitespace) {
        setSlashPosition(lastSlashIndex);
        const textBeforeSlash = beforeCursor.slice(0, lastSlashIndex);
        const position = calculateDropdownPosition(textBeforeSlash);
        setDropdownPosition(position);
        setSelectedIndex(0); // Reset selection to first item
        setAutocompleteOpen(true);
        setActiveColumn(null);
        setActivePath([]);
      } else if (autocompleteOpen) {
        setAutocompleteOpen(false);
        setSelectedIndex(0);
        setActiveColumn(null);
        setActivePath([]);
      }

      onChange(newValue);
    },
    [onChange, autocompleteOpen, calculateDropdownPosition],
  );

  const handleColumnSelect = useCallback(
    (referenceLabel: string) => {
      if (!inputRef.current) return;

      const input = inputRef.current;
      const end = input.selectionEnd || 0;

      // Use the tracked slash position to replace from the slash onwards
      const beforeSlash = value.slice(0, slashPosition);
      const afterSelection = value.slice(end);

      const newValue = beforeSlash + `{{${referenceLabel}}}` + afterSelection;
      const newCursorPos = slashPosition + `{{${referenceLabel}}}`.length;

      onChange(newValue);
      setAutocompleteOpen(false);
      setActiveColumn(null);
      setActivePath([]);

      // Set cursor position after the inserted text
      setTimeout(() => {
        if (input) {
          input.setSelectionRange(newCursorPos, newCursorPos);
          input.focus();
        }
      }, 0);
    },
    [value, onChange, slashPosition],
  );

  const handleInputClick = useCallback(() => {
    if (inputRef.current) {
      setCursorPosition(inputRef.current.selectionStart || 0);
    }
  }, []);

  const handleGenerate = useCallback(async () => {
    if (!value.trim() || isGenerating) return;
    await onGenerate();
  }, [value, isGenerating, onGenerate]);

  const inlineQuery = useMemo(() => {
    if (!autocompleteOpen) return '';
    const afterSlash = value.slice(slashPosition + 1, cursorPosition);
    if (/\s/.test(afterSlash)) return '';
    return afterSlash.toLowerCase();
  }, [value, cursorPosition, slashPosition, autocompleteOpen]);

  const filteredColumns = useMemo(() => {
    if (!inlineQuery) return columns;
    return columns.filter(col => {
      const q = inlineQuery;
      return col.label.toLowerCase().includes(q) || col.key.toLowerCase().includes(q);
    });
  }, [columns, inlineQuery]);

  const displayedItems = useMemo(() => {
    if (!activeColumn) {
      return filteredColumns.map((column) => ({
        kind: 'column' as const,
        column,
        expandable: isExpandableValue(getSampleValueForColumnKey(column.key)),
      }));
    }

    const root = getSampleValueForColumnKey(activeColumn.key);
    const current = getValueAtPath(root, activePath);
    const unwrapped = unwrapCellValue(current);

    let children: Array<{ key: string; label: string; expandable: boolean }> = [];
    if (Array.isArray(unwrapped)) {
      children = unwrapped.map((item, idx) => ({
        key: String(idx),
        label: String(idx),
        expandable: isExpandableValue(item),
      }));
    } else if (unwrapped && typeof unwrapped === 'object') {
      children = Object.keys(unwrapped as Record<string, unknown>).sort().map((k) => ({
        key: k,
        label: k,
        expandable: isExpandableValue((unwrapped as Record<string, unknown>)[k]),
      }));
    }

    return [
      { kind: 'back' as const },
      ...children.map((c) => ({ kind: 'field' as const, ...c })),
    ];
  }, [activeColumn, activePath, filteredColumns, getSampleValueForColumnKey, getValueAtPath, isExpandableValue, unwrapCellValue]);

  const handleItemSelect = useCallback((item: (typeof displayedItems)[number]) => {
    if (item.kind === 'back') {
      if (activePath.length > 0) {
        setActivePath((p) => p.slice(0, -1));
      } else {
        setActiveColumn(null);
      }
      return;
    }

    if (item.kind === 'column') {
      if (item.expandable) {
        setActiveColumn(item.column);
        setActivePath([]);
        setSelectedIndex(0);
        return;
      }
      handleColumnSelect(item.column.label);
      return;
    }

    if (item.expandable) {
      setActivePath((p) => [...p, item.key]);
      setSelectedIndex(0);
      return;
    }

    const path = [...activePath, item.key];
    const referenceLabel = `${activeColumn?.label || ''}.${path.join('.')}`;
    handleColumnSelect(referenceLabel);
  }, [activeColumn, activePath, handleColumnSelect]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (autocompleteOpen) {
        // Handle keyboard navigation in dropdown
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex(prev => Math.min(prev + 1, Math.max(displayedItems.length - 1, 0)));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex(prev => Math.max(prev - 1, 0));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (displayedItems[selectedIndex]) {
            handleItemSelect(displayedItems[selectedIndex]);
          }
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          if (displayedItems[selectedIndex]) {
            handleItemSelect(displayedItems[selectedIndex]);
          }
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          setAutocompleteOpen(false);
          setSelectedIndex(0);
          setActiveColumn(null);
          setActivePath([]);
          return;
        }
      }

      // Trigger autocomplete on '/' or Ctrl+Space
      if (e.key === '/' || (e.ctrlKey && e.key === ' ')) {
        if (e.key !== '/') {
          e.preventDefault();
          const cursor = inputRef.current?.selectionStart ?? cursorPosition;
          setSlashPosition(cursor);
          const textBefore = value.slice(0, cursor);
          const position = calculateDropdownPosition(textBefore);
          setDropdownPosition(position);
          setSelectedIndex(0);
          setAutocompleteOpen(true);
          setActiveColumn(null);
          setActivePath([]);
        }
      }
    },
    [autocompleteOpen, calculateDropdownPosition, cursorPosition, displayedItems, handleItemSelect, selectedIndex, slashPosition, value],
  );

  // Reset selected index when filtered columns change
  useEffect(() => {
    setSelectedIndex(0);
  }, [displayedItems]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        autocompleteOpen &&
        dropdownRef.current &&
        inputRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setAutocompleteOpen(false);
        setSelectedIndex(0);
        setActiveColumn(null);
        setActivePath([]);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [autocompleteOpen]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor="ai-prompt-input">{label}</Label>
        {showGenerateButton && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleGenerate}
            disabled={!value.trim() || isGenerating}
            className="h-6 px-2 text-xs"
          >
            {isGenerating ? (
              <>
                <Loader2 size={12} className="mr-1 animate-spin" />
                {generatingText}
              </>
            ) : (
              <>
                <Sparkles size={12} className="mr-1" />
                {generateButtonText}
              </>
            )}
          </Button>
        )}
      </div>
      <div className="relative">
        <textarea
          ref={inputRef}
          id="ai-prompt-input"
          value={value}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onClick={handleInputClick}
          placeholder={placeholder}
          className={`bg-background placeholder:text-muted-foreground focus-visible:ring-ring block w-full rounded-md border px-3 py-2 text-sm shadow-sm transition-colors outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 ${
            error ? 'border-destructive focus-visible:ring-destructive' : 'border-input'
          } min-h-24 resize-y`}
          disabled={isGenerating}
        />
        {error && <p className="text-destructive mt-1 text-sm">{error}</p>}

        {/* Hidden element for measuring text width */}
        <span
          ref={measureRef}
          className="pointer-events-none absolute -top-full -left-full whitespace-pre opacity-0"
          style={{
            font: 'inherit',
            fontSize: 'inherit',
            fontFamily: 'inherit',
            lineHeight: 'inherit',
            letterSpacing: 'inherit',
          }}
        />

        {/* Column autocomplete dropdown positioned at cursor - rendered via portal */}
        {autocompleteOpen && portalTarget && createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[9999] flex pointer-events-auto"
            style={{
              top: `${dropdownPosition.top}px`,
              left: `${dropdownPosition.left}px`,
            }}
            onWheel={handleDropdownWheel}
          >
            {/* Main dropdown */}
            <div className="bg-popover text-popover-foreground w-72 rounded-md border shadow-lg">
              <Command>
                <CommandList className="max-h-60 p-2">
                  <CommandEmpty>No columns found.</CommandEmpty>
                  <CommandGroup>
                    {displayedItems.map((item, index) => {
                      const isLeaf = item.kind !== 'back' && !(item.kind === 'column' ? item.expandable : item.expandable);
                      return (
                        <CommandItem
                          key={
                            item.kind === 'back'
                              ? 'back'
                              : item.kind === 'column'
                                ? `col:${item.column.key}`
                                : `field:${[activeColumn?.key, ...activePath, item.key].filter(Boolean).join('.')}`
                          }
                          value={
                            item.kind === 'back'
                              ? 'back'
                              : item.kind === 'column'
                                ? item.column.key
                                : item.key
                          }
                          onSelect={() => handleItemSelect(item)}
                          onMouseEnter={() => isLeaf ? setHoveredIndex(index) : setHoveredIndex(null)}
                          onMouseLeave={() => setHoveredIndex(null)}
                          className={`cursor-pointer rounded px-3 py-2 ${
                            index === selectedIndex
                              ? 'bg-accent text-accent-foreground'
                              : 'hover:bg-accent/50'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            {item.kind === 'back' ? (
                              <>
                                <ChevronLeft className="h-4 w-4 flex-shrink-0" />
                                <span className="font-medium">Back</span>
                              </>
                            ) : item.kind === 'column' ? (
                              <span className="min-w-0 flex-1 truncate font-medium">{item.column.label}</span>
                            ) : (
                              <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                            )}
                          </div>
                          {item.kind !== 'back' && (item.kind === 'column' ? item.expandable : item.expandable) && (
                            <ChevronRight className="h-4 w-4 flex-shrink-0" />
                          )}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
              </Command>
            </div>

            {/* Sample data preview panel */}
            {hoveredIndex !== null && displayedItems[hoveredIndex] && (() => {
              const item = displayedItems[hoveredIndex];
              if (item.kind === 'back') return null;
              const colKey = item.kind === 'column' ? item.column.key : activeColumn?.key;
              if (!colKey) return null;
              const path = item.kind === 'column' ? [] : [...activePath, item.key];
              const samples = getSampleValuesForPath(colKey, path);
              if (samples.length === 0) return null;
              const displayName = item.kind === 'column' 
                ? item.column.label 
                : [...(activeColumn ? [activeColumn.label] : []), ...activePath, item.label].join('.');
              return (
                <div className="bg-popover text-popover-foreground ml-1 w-48 rounded-md border shadow-lg">
                  <div className="border-b px-3 py-2">
                    <span className="text-muted-foreground truncate text-xs font-medium">{displayName}</span>
                  </div>
                  <div className="max-h-60 overflow-y-auto overscroll-contain p-2" data-sample-scroll="true">
                    {samples.map((sample, i) => (
                      <div key={i} className="text-muted-foreground truncate px-2 py-1 text-xs">
                        {sample || <span className="italic">empty</span>}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>,
          portalTarget
        )}
      </div>
      <div className="text-muted-foreground text-xs">
        Tip: Type <kbd className="bg-muted rounded px-1 py-0.5 text-xs font-semibold">/</kbd> to
        reference columns, use{' '}
        <kbd className="bg-muted rounded px-1 py-0.5 text-xs font-semibold">↑↓</kbd> to navigate,{' '}
        <kbd className="bg-muted rounded px-1 py-0.5 text-xs font-semibold">Enter</kbd> to insert
      </div>
    </div>
  );
}
