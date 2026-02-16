'use client';

import { useState, useMemo } from 'react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface ColumnOption {
  key: string;
  label: string;
  excelRef: string; // A, B, C, etc.
}

interface ColumnReferenceAutocompleteProps {
  columns: ColumnOption[];
  onSelect: (columnRef: string) => void;
  trigger: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ColumnReferenceAutocomplete({
  columns,
  onSelect,
  trigger,
  open,
  onOpenChange,
}: ColumnReferenceAutocompleteProps) {
  const [search, setSearch] = useState('');

  const filteredColumns = useMemo(() => {
    if (!search) return columns;

    const searchLower = search.toLowerCase();
    return columns.filter(
      col =>
        col.key.toLowerCase().includes(searchLower) ||
        col.label.toLowerCase().includes(searchLower) ||
        col.excelRef.toLowerCase().includes(searchLower),
    );
  }, [columns, search]);

  const handleSelect = (columnRef: string) => {
    onSelect(columnRef);
    onOpenChange(false);
    setSearch('');
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search columns..." value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty>No columns found.</CommandEmpty>
            <CommandGroup heading="Available Columns">
              {filteredColumns.map(column => (
                <CommandItem
                  key={column.key}
                  value={column.key}
                  // Insert display header label into {{...}}
                  onSelect={() => handleSelect(column.label)}
                  className="flex items-center justify-between"
                >
                  <div>
                    <div className="font-medium">{column.label}</div>
                    <div className="text-muted-foreground text-sm">{column.key}</div>
                  </div>
                  <div className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">
                    {column.excelRef}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
