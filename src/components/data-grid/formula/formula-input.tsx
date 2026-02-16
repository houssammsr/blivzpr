'use client';

import { useState, useRef, useCallback } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ColumnReferenceAutocomplete } from './column-reference-autocomplete';
import { Button } from '@/components/ui/button';
import { TableIcon } from 'lucide-react';

interface ColumnOption {
  key: string;
  label: string;
  excelRef: string;
}

interface FormulaInputProps {
  value: string;
  onChange: (value: string) => void;
  columns: ColumnOption[];
  placeholder?: string;
  label?: string;
  error?: string;
}

export function FormulaInput({
  value,
  onChange,
  columns,
  placeholder = 'Enter formula (e.g., =SUM(A:A), =IF(B1>0, "Yes", "No"))',
  label = 'Formula Expression',
  error,
}: FormulaInputProps) {
  const [autocompleteOpen, setAutocompleteOpen] = useState(false);
  const [cursorPosition, setCursorPosition] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = e.target.value;
      setCursorPosition(e.target.selectionStart || 0);
      onChange(newValue);
    },
    [onChange],
  );

  const handleColumnSelect = useCallback(
    (columnRef: string) => {
      if (!inputRef.current) return;

      const input = inputRef.current;
      const start = input.selectionStart || 0;
      const end = input.selectionEnd || 0;

      // Insert as {{Header}} instead of raw letters for clarity
      const newValue = value.slice(0, start) + `{{${columnRef}}}` + value.slice(end);
      onChange(newValue);

      // Set cursor position after the inserted text
      setTimeout(() => {
        if (input) {
          const newCursorPos = start + columnRef.length;
          input.setSelectionRange(newCursorPos, newCursorPos);
          input.focus();
        }
      }, 0);
    },
    [value, onChange],
  );

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    // Open autocomplete when user types certain characters
    if (e.key === '@' || (e.ctrlKey && e.key === ' ')) {
      e.preventDefault();
      setAutocompleteOpen(true);
    }
  }, []);

  const handleInputClick = useCallback(() => {
    if (inputRef.current) {
      setCursorPosition(inputRef.current.selectionStart || 0);
    }
  }, []);

  const openColumnPicker = useCallback(() => {
    setAutocompleteOpen(true);
  }, []);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor="formula-input">{label}</Label>
        <ColumnReferenceAutocomplete
          columns={columns}
          onSelect={handleColumnSelect}
          open={autocompleteOpen}
          onOpenChange={setAutocompleteOpen}
          trigger={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openColumnPicker}
              className="h-6 px-2 text-xs"
            >
              <TableIcon size={12} className="mr-1" />
              Columns
            </Button>
          }
        />
      </div>
      <div className="relative">
        <Input
          ref={inputRef}
          id="formula-input"
          value={value}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onClick={handleInputClick}
          placeholder={placeholder}
          className={error ? 'border-destructive focus-visible:ring-destructive' : ''}
        />
        {error && <p className="text-destructive mt-1 text-sm">{error}</p>}
      </div>
      <div className="text-muted-foreground text-xs">
        Tip: Press <kbd className="bg-muted rounded px-1 py-0.5 text-xs font-semibold">@</kbd> or{' '}
        <kbd className="bg-muted rounded px-1 py-0.5 text-xs font-semibold">Ctrl+Space</kbd> to
        reference columns
      </div>
    </div>
  );
}
