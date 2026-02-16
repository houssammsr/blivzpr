'use client';

import {
  forwardRef,
  useImperativeHandle,
  useState,
  useRef,
  useEffect,
  useCallback,
} from 'react';
import { ICellEditorParams } from 'ag-grid-community';
import { createPortal } from 'react-dom';
import { X, Maximize2, Minimize2 } from 'lucide-react';

export const TextCellPopupEditor = forwardRef<any, ICellEditorParams>(
  (props, ref) => {
    const { value, eGridCell, stopEditing } = props;
    
    const onValueChange = (props as any)?.onValueChange as
      | ((nextValue: any) => void)
      | undefined;

    // Convert value to string for editing
    const rawInitialValue = (props as any)?.initialValue ?? value;
    const initialValue = rawInitialValue === null || rawInitialValue === undefined
      ? ''
      : typeof rawInitialValue === 'string'
        ? rawInitialValue
        : JSON.stringify(rawInitialValue);
    
    const [editValue, setEditValue] = useState<string>(initialValue);
    const [isExpanded, setIsExpanded] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    
    // Use ref to always have the latest value for AG Grid's getValue call
    const editValueRef = useRef<string>(initialValue);

    // Calculate position based on cell location
    const [position, setPosition] = useState({ top: 0, left: 0 });

    useEffect(() => {
      if (eGridCell) {
        const rect = eGridCell.getBoundingClientRect();
        const popupWidth = isExpanded ? 400 : 250;
        const popupHeight = isExpanded ? 250 : 120;
        
        // Calculate position, keeping popup within viewport
        let top = rect.top;
        let left = rect.left;
        
        // Adjust if popup would go off right edge
        if (left + popupWidth > window.innerWidth - 20) {
          left = window.innerWidth - popupWidth - 20;
        }
        
        // Adjust if popup would go off bottom edge
        if (top + popupHeight > window.innerHeight - 20) {
          top = rect.top - popupHeight + rect.height;
          if (top < 20) top = 20;
        }
        
        setPosition({ top, left });
      }
    }, [eGridCell, isExpanded]);

    // Focus textarea on mount
    useEffect(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.select();
      }
    }, []);

    // Handle click outside to close
    useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(event.target as Node)
        ) {
          stopEditing();
        }
      };

      // Delay adding listener to prevent immediate close
      const timeoutId = setTimeout(() => {
        document.addEventListener('mousedown', handleClickOutside);
      }, 100);

      return () => {
        clearTimeout(timeoutId);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }, [stopEditing]);

    // Handle escape key to close
    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
          stopEditing();
        }
        // Enter without shift saves and closes
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          stopEditing();
        }
      },
      [stopEditing]
    );

    // Expose methods AG Grid expects from cell editors
    useImperativeHandle(ref, () => ({
      getValue: () => editValueRef.current,
      isCancelBeforeStart: () => false,
      isCancelAfterEnd: () => false,
      isPopup: () => true,
      getPopupPosition: () => 'over',
    }), []);

    const popupContent = (
      <div
        ref={containerRef}
        className="fixed z-[9999] bg-background border border-border rounded-lg shadow-lg overflow-hidden"
        style={{
          top: position.top,
          left: position.left,
          minWidth: isExpanded ? '400px' : '250px',
          maxWidth: isExpanded ? '600px' : '400px',
          width: isExpanded ? '400px' : 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-2 py-1.5 bg-muted/50 border-b border-border">
          <span className="text-xs text-muted-foreground font-medium">
            Edit Text
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1 rounded hover:bg-muted transition-colors"
              title={isExpanded ? 'Collapse' : 'Expand'}
            >
              {isExpanded ? (
                <Minimize2 className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </button>
            <button
              type="button"
              onClick={() => stopEditing()}
              className="p-1 rounded hover:bg-muted transition-colors"
              title="Close (auto-saves)"
            >
              <X className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </div>
        </div>

        {/* Textarea */}
        <div className="p-2">
          <textarea
            ref={textareaRef}
            value={editValue}
            onChange={(e) => {
              editValueRef.current = e.target.value;
              setEditValue(e.target.value);

              if (onValueChange) {
                onValueChange(e.target.value);
              }
            }}
            onKeyDown={handleKeyDown}
            className="w-full bg-transparent border-none outline-none resize-y text-sm"
            style={{
              minHeight: isExpanded ? '150px' : '60px',
              maxHeight: isExpanded ? '400px' : '200px',
            }}
            placeholder="Enter text..."
          />
        </div>

        {/* Footer hint */}
        <div className="px-2 py-1 border-t border-border bg-muted/30">
          <span className="text-[10px] text-muted-foreground">
            Press <kbd className="px-1 py-0.5 rounded bg-muted text-[10px]">Esc</kbd> or click outside to save • <kbd className="px-1 py-0.5 rounded bg-muted text-[10px]">Shift+Enter</kbd> for new line
          </span>
        </div>
      </div>
    );

    // Render portal to body so it's not clipped by grid container
    return createPortal(popupContent, document.body);
  }
);

TextCellPopupEditor.displayName = 'TextCellPopupEditor';
