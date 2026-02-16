'use client';

import { Play, Copy } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface CellRangeContextMenuProps {
  x: number;
  y: number;
  cellCount: number;
  onClose: () => void;
  onRun: () => void;
  onCopy: () => void;
  isRunnable?: boolean;
  columnKind?: string | null;
}

export function CellRangeContextMenu({
  x,
  y,
  cellCount,
  onClose,
  onRun,
  onCopy,
  isRunnable = false,
  columnKind,
}: CellRangeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    // Close on escape key
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="fixed z-50 min-w-[180px] rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
      style={{
        left: `${x}px`,
        top: `${y}px`,
      }}
    >
      {isRunnable && (
        <>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRun();
              onClose();
            }}
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground outline-none"
          >
            <Play className="h-4 w-4" />
            <span>
              Run {cellCount} {cellCount === 1 ? 'row' : 'rows'}
              {columnKind && (
                <span className="text-muted-foreground ml-1">
                  ({columnKind === 'ai' ? 'AI Text' : columnKind === 'scrape' ? 'Scrape' : 'Research'})
                </span>
              )}
            </span>
          </button>
          <div className="h-px bg-border my-1" />
        </>
      )}

      <button
        onClick={(e) => {
          e.stopPropagation();
          onCopy();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground outline-none"
      >
        <Copy className="h-4 w-4" />
        <span>Copy</span>
      </button>
    </div>
  );
}
