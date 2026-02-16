'use client';

import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { JsonTreeViewer } from './json-tree-viewer';
import { RavenSourcesDisplay } from './raven-sources-display';
import { cn } from '@/lib/utils';

interface JsonSidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  data: unknown;
  title?: string;
  className?: string;
  onExtractField?: (fieldPath: string, fieldName: string, value: unknown) => void;
  columnKind?: string;
}

export function JsonSidePanel({
  isOpen,
  onClose,
  data,
  title = 'Data Details',
  className,
  onExtractField,
  columnKind,
}: JsonSidePanelProps) {
  if (!isOpen) return null;

  return (
    <div className={cn('fixed inset-0 z-50', className)}>
      {/* Backdrop - no overlay as requested */}
      <div className="absolute inset-0" onClick={onClose} />

      {/* Side Panel */}
      <div className="absolute top-6 right-6 bottom-6 w-96 max-w-[90vw] min-w-0">
        <div className="bg-background border-border flex h-full min-w-0 flex-col rounded-lg border shadow-lg">
          {/* Header */}
          <div className="border-border flex items-center justify-between border-b p-4">
            <h3 className="text-foreground text-lg font-semibold">{title}</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="hover:bg-muted h-8 w-8 p-0"
            >
              <X className="h-4 w-4" />
              <span className="sr-only">Close</span>
            </Button>
          </div>

          {/* Content */}
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="h-full overflow-auto">
              <div className="p-4">
                {columnKind === 'raven' || columnKind === 'eagle' ? (
                  <RavenSourcesDisplay data={data} onExtractField={onExtractField} showScore={false} />
                ) : columnKind === 'falcon' ? (
                  <RavenSourcesDisplay data={data} onExtractField={onExtractField} showScore={true} />
                ) : (
                  <JsonTreeViewer data={data} onExtractField={onExtractField} />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
