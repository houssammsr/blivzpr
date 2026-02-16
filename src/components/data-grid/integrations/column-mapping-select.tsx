'use client';

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Columns } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';

interface ColumnOption {
  key: string;
  name: string;
}

export interface ColumnMapping {
  columnKey: string;
  columnName: string;
  path?: string; // Dot-notation path for nested fields (e.g., "company.domain")
}

interface ColumnMappingSelectProps {
  value: ColumnMapping | null;
  onChange: (mapping: ColumnMapping | null) => void;
  columns: ColumnOption[];
  sampleRows?: Array<Record<string, unknown>>;
  placeholder?: string;
  disabled?: boolean;
}

interface DisplayItem {
  kind: 'back' | 'column' | 'field';
  key: string;
  label: string;
  expandable: boolean;
  column?: ColumnOption;
}

export function ColumnMappingSelect({
  value,
  onChange,
  columns,
  sampleRows = [],
  placeholder = 'Select column...',
  disabled = false,
}: ColumnMappingSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeColumn, setActiveColumn] = useState<ColumnOption | null>(null);
  const [activePath, setActivePath] = useState<string[]>([]);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [search, setSearch] = useState('');
  
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0, width: 0 });

  // Get portal target (last radix portal or body)
  const portalTarget = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const portals = document.querySelectorAll<HTMLElement>('[data-radix-portal]');
    return portals.length > 0 ? portals[portals.length - 1] : document.body;
  }, [open]);

  // Calculate dropdown position relative to button
  const updateDropdownPosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setDropdownPosition({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 320),
    });
  }, []);

  // Update position when opened
  useEffect(() => {
    if (open) {
      updateDropdownPosition();
      window.addEventListener('scroll', updateDropdownPosition, true);
      window.addEventListener('resize', updateDropdownPosition);
      return () => {
        window.removeEventListener('scroll', updateDropdownPosition, true);
        window.removeEventListener('resize', updateDropdownPosition);
      };
    }
  }, [open, updateDropdownPosition]);

  // Handle wheel events for proper scrolling
  const handleDropdownWheel = useCallback((e: React.WheelEvent) => {
    const target = e.target as HTMLElement | null;
    
    // Check if scrolling sample panel
    const sampleScrollEl = target?.closest('[data-sample-scroll="true"]') as HTMLElement | null;
    if (sampleScrollEl && sampleScrollEl.scrollHeight > sampleScrollEl.clientHeight) {
      e.stopPropagation();
      sampleScrollEl.scrollTop += e.deltaY;
      return;
    }

    // Scroll the command list
    const listEl = dropdownRef.current?.querySelector<HTMLElement>('[data-slot="command-list"]');
    if (listEl && listEl.scrollHeight > listEl.clientHeight) {
      e.stopPropagation();
      listEl.scrollTop += e.deltaY;
    }
  }, []);

  // Unwrap { value, sources } wrapper pattern
  const unwrapCellValue = useCallback((v: unknown): unknown => {
    if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in (v as Record<string, unknown>)) {
      return unwrapCellValue((v as Record<string, unknown>).value);
    }
    return v;
  }, []);

  // Get sample value for a column
  const getSampleValueForColumn = useCallback(
    (columnKey: string): unknown => {
      if (!sampleRows || sampleRows.length === 0) return undefined;
      for (const row of sampleRows) {
        if (!row) continue;
        const v = unwrapCellValue(row[columnKey]);
        if (v !== null && v !== undefined && v !== '') return v;
      }
      return undefined;
    },
    [sampleRows, unwrapCellValue]
  );

  // Get value at a nested path
  const getValueAtPath = useCallback(
    (root: unknown, path: string[]): unknown => {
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
    },
    [unwrapCellValue]
  );

  // Check if a value can be drilled into
  const isExpandable = useCallback(
    (v: unknown): boolean => {
      const unwrapped = unwrapCellValue(v);
      if (unwrapped === null || unwrapped === undefined) return false;
      if (Array.isArray(unwrapped)) return unwrapped.length > 0;
      if (typeof unwrapped === 'object') return Object.keys(unwrapped as Record<string, unknown>).length > 0;
      return false;
    },
    [unwrapCellValue]
  );

  // Get sample values for a path (for preview panel)
  const getSampleValuesForPath = useCallback(
    (columnKey: string, path: string[]): string[] => {
      const samples: string[] = [];
      const maxSamples = 5;
      
      // Always return exactly 5 samples (padding with empty if needed)
      for (let i = 0; i < maxSamples; i++) {
        if (!sampleRows || i >= sampleRows.length) {
          samples.push('');
          continue;
        }
        
        const row = sampleRows[i];
        if (!row) {
          samples.push('');
          continue;
        }
        
        const root = unwrapCellValue(row[columnKey]);
        const val = path.length > 0 ? getValueAtPath(root, path) : root;
        if (val !== null && val !== undefined) {
          const strVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
          samples.push(strVal.length > 60 ? strVal.slice(0, 57) + '...' : strVal);
        } else {
          samples.push('');
        }
      }
      
      return samples;
    },
    [sampleRows, unwrapCellValue, getValueAtPath]
  );

  // Build display items based on current state
  const displayedItems = useMemo((): DisplayItem[] => {
    if (!activeColumn) {
      // Show top-level columns, filtered by search
      const filtered = search
        ? columns.filter(col => 
            col.name.toLowerCase().includes(search.toLowerCase()) ||
            col.key.toLowerCase().includes(search.toLowerCase())
          )
        : columns;
      
      return filtered.map((col) => {
        const sampleValue = getSampleValueForColumn(col.key);
        return {
          kind: 'column' as const,
          key: col.key,
          label: col.name,
          expandable: isExpandable(sampleValue),
          column: col,
        };
      });
    }

    // Show nested fields
    const root = getSampleValueForColumn(activeColumn.key);
    const current = getValueAtPath(root, activePath);
    const unwrapped = unwrapCellValue(current);

    const items: DisplayItem[] = [
      { kind: 'back', key: '__back__', label: 'Back', expandable: false },
    ];

    if (Array.isArray(unwrapped)) {
      unwrapped.slice(0, 20).forEach((item, idx) => {
        items.push({
          kind: 'field',
          key: String(idx),
          label: `[${idx}]`,
          expandable: isExpandable(item),
        });
      });
    } else if (unwrapped && typeof unwrapped === 'object') {
      Object.keys(unwrapped as Record<string, unknown>).sort().forEach((k) => {
        const val = (unwrapped as Record<string, unknown>)[k];
        items.push({
          kind: 'field',
          key: k,
          label: k,
          expandable: isExpandable(val),
        });
      });
    }

    return items;
  }, [activeColumn, activePath, columns, search, getSampleValueForColumn, getValueAtPath, isExpandable, unwrapCellValue]);

  // Handle item selection
  const handleItemSelect = useCallback((item: DisplayItem) => {
    if (item.kind === 'back') {
      if (activePath.length > 0) {
        setActivePath(p => p.slice(0, -1));
      } else {
        setActiveColumn(null);
      }
      setSelectedIndex(0);
      setHoveredIndex(null);
      return;
    }

    if (item.kind === 'column') {
      if (item.expandable) {
        // Drill into column
        setActiveColumn(item.column!);
        setActivePath([]);
        setSelectedIndex(0);
        setHoveredIndex(null);
      } else {
        // Select simple column
        onChange({
          columnKey: item.key,
          columnName: item.label,
        });
        closeDropdown();
      }
      return;
    }

    // Field item
    if (item.expandable) {
      // Drill deeper
      setActivePath(p => [...p, item.key]);
      setSelectedIndex(0);
      setHoveredIndex(null);
    } else {
      // Select this path
      const fullPath = [...activePath, item.key].join('.');
      onChange({
        columnKey: activeColumn!.key,
        columnName: activeColumn!.name,
        path: fullPath,
      });
      closeDropdown();
    }
  }, [activeColumn, activePath, onChange]);

  // Handle drill-in (expand) without selecting
  const handleDrillIn = useCallback((item: DisplayItem, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    
    if (item.kind === 'column' && item.expandable) {
      setActiveColumn(item.column!);
      setActivePath([]);
      setSelectedIndex(0);
      setHoveredIndex(null);
    } else if (item.kind === 'field' && item.expandable) {
      setActivePath(p => [...p, item.key]);
      setSelectedIndex(0);
      setHoveredIndex(null);
    }
  }, []);

  const closeDropdown = useCallback(() => {
    setOpen(false);
    setActiveColumn(null);
    setActivePath([]);
    setSelectedIndex(0);
    setHoveredIndex(null);
    setSearch('');
  }, []);

  // Handle keyboard navigation
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => Math.min(prev + 1, displayedItems.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (displayedItems[selectedIndex]) {
        handleItemSelect(displayedItems[selectedIndex]);
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const item = displayedItems[selectedIndex];
      if (item && item.expandable) {
        handleItemSelect(item);
      }
    } else if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
      if (activeColumn && (e.key === 'ArrowLeft' || (e.key === 'Backspace' && search === ''))) {
        e.preventDefault();
        if (activePath.length > 0) {
          setActivePath(p => p.slice(0, -1));
        } else {
          setActiveColumn(null);
        }
        setSelectedIndex(0);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeDropdown();
    }
  }, [displayedItems, selectedIndex, handleItemSelect, activeColumn, activePath, search, closeDropdown]);

  // Reset selected index when items change
  useEffect(() => {
    setSelectedIndex(0);
  }, [displayedItems.length]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        closeDropdown();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open, closeDropdown]);

  // Display value
  const displayValue = useMemo(() => {
    if (!value) return null;
    if (value.path) {
      return `${value.columnName}.${value.path}`;
    }
    return value.columnName;
  }, [value]);

  // Current path breadcrumb
  const currentPath = useMemo(() => {
    if (!activeColumn) return null;
    const parts = [activeColumn.name, ...activePath];
    return parts.join('.');
  }, [activeColumn, activePath]);

  return (
    <>
      <Button
        ref={buttonRef}
        variant="outline"
        role="combobox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn(
          'w-full justify-between font-normal',
          !value && 'text-muted-foreground'
        )}
        disabled={disabled}
      >
        <span className="flex items-center gap-2 truncate">
          <Columns className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          {displayValue || placeholder}
        </span>
        <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
      </Button>

      {open && portalTarget && createPortal(
        <div
          ref={dropdownRef}
          className="fixed z-[9999] flex pointer-events-auto"
          style={{
            top: `${dropdownPosition.top}px`,
            left: `${dropdownPosition.left}px`,
          }}
          onWheel={handleDropdownWheel}
          onKeyDown={handleKeyDown}
        >
          {/* Main dropdown */}
          <div 
            className="bg-popover text-popover-foreground rounded-md border shadow-lg"
            style={{ width: `${Math.min(dropdownPosition.width, 320)}px` }}
          >
            <Command shouldFilter={false}>
              {/* Search input - only show at top level */}
              {!activeColumn && (
                <div className="flex items-center border-b px-3">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Search columns..."
                    className="flex h-9 w-full bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
                    autoFocus
                  />
                </div>
              )}

              {/* Current path indicator when drilling */}
              {activeColumn && (
                <div className="border-b px-3 py-2">
                  <span className="text-xs text-muted-foreground">
                    Path: <span className="font-mono text-foreground">{currentPath}</span>
                  </span>
                </div>
              )}

              <CommandList className="max-h-64 overflow-y-auto p-1">
                <CommandEmpty>No columns found.</CommandEmpty>
                <CommandGroup>
                  {displayedItems.map((item, index) => {
                    const isSelected = index === selectedIndex;
                    const isCurrentValue = 
                      value?.columnKey === item.key && 
                      !value?.path && 
                      item.kind === 'column';

                    return (
                      <CommandItem
                        key={`${item.kind}-${item.key}`}
                        value={item.key}
                        onSelect={() => handleItemSelect(item)}
                        onMouseEnter={() => {
                          setSelectedIndex(index);
                          if (item.kind !== 'back') {
                            setHoveredIndex(index);
                          }
                        }}
                        onMouseLeave={() => setHoveredIndex(null)}
                        className={cn(
                          'cursor-pointer rounded px-3 py-2 text-sm flex items-center justify-between gap-2',
                          isSelected && 'bg-accent text-accent-foreground'
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {item.kind === 'back' ? (
                            <>
                              <ChevronLeft className="h-4 w-4 flex-shrink-0" />
                              <span className="font-medium">Back</span>
                            </>
                          ) : (
                            <>
                              {isCurrentValue && (
                                <Check className="h-4 w-4 flex-shrink-0 text-primary" />
                              )}
                              <span className="truncate">{item.label}</span>
                            </>
                          )}
                        </div>

                        {item.kind !== 'back' && item.expandable && (
                          <button
                            type="button"
                            onClick={(e) => handleDrillIn(item, e)}
                            className="p-1 hover:bg-background rounded flex-shrink-0"
                            title="Expand nested fields"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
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

            const colKey = item.kind === 'column' ? item.key : activeColumn?.key;
            if (!colKey) return null;

            const path = item.kind === 'column' ? [] : [...activePath, item.key];
            const samples = getSampleValuesForPath(colKey, path);

            const displayName = item.kind === 'column'
              ? item.label
              : [activeColumn?.name, ...activePath, item.label].filter(Boolean).join('.');

            return (
              <div className="bg-popover text-popover-foreground ml-1 w-56 rounded-md border shadow-lg flex-shrink-0">
                <div className="border-b px-3 py-2">
                  <span className="text-xs font-medium text-muted-foreground truncate block">
                    {displayName}
                  </span>
                </div>
                <div 
                  className="max-h-48 overflow-y-auto overscroll-contain p-2 space-y-1"
                  data-sample-scroll="true"
                >
                  {samples.map((sample, i) => (
                    <div 
                      key={i} 
                      className="text-xs px-2 py-1.5 rounded bg-muted/50 font-mono break-all"
                    >
                      {sample || <span className="text-muted-foreground italic">empty</span>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>,
        portalTarget
      )}
    </>
  );
}
