'use client';

import { useState } from 'react';
import { ChevronRight, ChevronDown, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface JsonTreeViewerProps {
  data: unknown;
  className?: string;
  onExtractField?: (fieldPath: string, fieldName: string, value: unknown) => void;
}

interface JsonNodeProps {
  data: unknown;
  level?: number;
  label?: string;
  isLast?: boolean;
  currentPath?: string;
  onExtractField?: (fieldPath: string, fieldName: string, value: unknown) => void;
}

function JsonNode({
  data,
  level = 0,
  label,
  isLast = true,
  currentPath = '',
  onExtractField,
}: JsonNodeProps) {
  const [isExpanded, setIsExpanded] = useState(level < 2); // Auto-expand first 2 levels
  const [isHovered, setIsHovered] = useState(false);

  const indent = level * 16; // 16px per level

  // Build the field path for this node
  const fieldPath = currentPath ? `${currentPath}.${label}` : label || '';

  // Show extract button for leaf nodes (non-object/array values) or when we have a label
  const showExtractButton = label && onExtractField && isHovered;

  const ExtractFieldButton = ({
    tooltip,
    onSelect,
    stopPropagation = false,
  }: {
    tooltip: string;
    onSelect: () => void;
    stopPropagation?: boolean;
  }) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="absolute top-0 right-2 h-6 w-6 p-0 opacity-0 transition-opacity group-hover:opacity-100"
          onClick={e => {
            if (stopPropagation) e.stopPropagation();
            onSelect();
          }}
        >
          <Plus className="h-3 w-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="left">{tooltip}</TooltipContent>
    </Tooltip>
  );

  // Handle null and undefined
  if (data === null) {
    return (
      <div
        className="group relative flex w-full min-w-0 items-start overflow-hidden py-1 pr-8"
        style={{ paddingLeft: indent }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {label && <span className="text-foreground mr-2">{label}:</span>}
        <span className="font-medium break-all whitespace-pre-wrap text-orange-600 dark:text-orange-400">
          null
        </span>
        {showExtractButton && (
          <ExtractFieldButton
            tooltip={`Extract "${label}" as column`}
            onSelect={() => onExtractField?.(fieldPath, label!, data)}
          />
        )}
      </div>
    );
  }

  if (data === undefined) {
    return (
      <div
        className="group relative flex w-full min-w-0 items-start overflow-hidden py-1 pr-8"
        style={{ paddingLeft: indent }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {label && <span className="text-foreground mr-2">{label}:</span>}
        <span className="font-medium break-all whitespace-pre-wrap text-gray-500">undefined</span>
        {showExtractButton && (
          <ExtractFieldButton
            tooltip={`Extract "${label}" as column`}
            onSelect={() => onExtractField?.(fieldPath, label!, data)}
          />
        )}
      </div>
    );
  }

  // Handle primitives
  if (typeof data === 'string') {
    return (
      <div
        className="group relative flex w-full min-w-0 items-start overflow-hidden py-1 pr-8"
        style={{ paddingLeft: indent }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {label && <span className="text-foreground mr-2">{label}:</span>}
        <span className="break-all whitespace-pre-wrap text-blue-600 dark:text-blue-400">
          {data}
        </span>
        {showExtractButton && (
          <ExtractFieldButton
            tooltip={`Extract "${label}" as column`}
            onSelect={() => onExtractField?.(fieldPath, label!, data)}
          />
        )}
      </div>
    );
  }

  if (typeof data === 'number') {
    return (
      <div
        className="group relative flex w-full min-w-0 items-start overflow-hidden py-1 pr-8"
        style={{ paddingLeft: indent }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {label && <span className="text-foreground mr-2">{label}:</span>}
        <span className="font-medium break-all whitespace-pre-wrap text-blue-600 dark:text-blue-400">
          {data}
        </span>
        {showExtractButton && (
          <ExtractFieldButton
            tooltip={`Extract "${label}" as column`}
            onSelect={() => onExtractField?.(fieldPath, label!, data)}
          />
        )}
      </div>
    );
  }

  if (typeof data === 'boolean') {
    return (
      <div
        className="group relative flex w-full min-w-0 items-start overflow-hidden py-1 pr-8"
        style={{ paddingLeft: indent }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {label && <span className="text-foreground mr-2">{label}:</span>}
        <span className="font-medium break-all whitespace-pre-wrap text-purple-600 dark:text-purple-400">
          {data ? 'true' : 'false'}
        </span>
        {showExtractButton && (
          <Button
            size="sm"
            variant="ghost"
            className="absolute top-0 right-2 h-6 w-6 p-0 opacity-0 transition-opacity group-hover:opacity-100"
            onClick={() => onExtractField?.(fieldPath, label!, data)}
            title={`Extract "${label}" as column`}
          >
            <Plus className="h-3 w-3" />
          </Button>
        )}
      </div>
    );
  }

  // Handle arrays
  if (Array.isArray(data)) {
    const isEmpty = data.length === 0;
    return (
      <div>
        <div
          className="hover:bg-muted/50 group relative flex w-full min-w-0 cursor-pointer items-center overflow-hidden rounded-sm py-1 pr-8"
          style={{ paddingLeft: indent }}
          onClick={() => setIsExpanded(!isExpanded)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {!isEmpty && (
            <div className="mr-1 flex-shrink-0">
              {isExpanded ? (
                <ChevronDown className="text-foreground h-4 w-4" />
              ) : (
                <ChevronRight className="text-foreground h-4 w-4" />
              )}
            </div>
          )}
          {label && <span className="text-foreground mr-2">{label}:</span>}
          <span className="text-muted-foreground break-all whitespace-pre-wrap">
            Array {isEmpty ? '(empty)' : `(${data.length} items)`}
          </span>
          {showExtractButton && (
            <ExtractFieldButton
              tooltip={`Extract "${label}" as column`}
              stopPropagation
              onSelect={() => onExtractField?.(fieldPath, label!, data)}
            />
          )}
        </div>
        {isExpanded && !isEmpty && (
          <div>
            {data.map((item, index) => (
              <JsonNode
                key={index}
                data={item}
                level={level + 1}
                label={index.toString()}
                isLast={index === data.length - 1}
                currentPath={fieldPath}
                onExtractField={onExtractField}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Handle objects
  if (typeof data === 'object') {
    const entries = Object.entries(data);
    const isEmpty = entries.length === 0;

    return (
      <div>
        <div
          className="hover:bg-muted/50 group relative flex w-full min-w-0 cursor-pointer items-center overflow-hidden rounded-sm py-1 pr-8"
          style={{ paddingLeft: indent }}
          onClick={() => setIsExpanded(!isExpanded)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {!isEmpty && (
            <div className="mr-1 flex-shrink-0">
              {isExpanded ? (
                <ChevronDown className="text-foreground h-4 w-4" />
              ) : (
                <ChevronRight className="text-foreground h-4 w-4" />
              )}
            </div>
          )}
          {label && <span className="text-foreground mr-2">{label}:</span>}
          <span className="text-muted-foreground break-all whitespace-pre-wrap">
            Object {isEmpty ? '(empty)' : `(${entries.length} properties)`}
          </span>
          {showExtractButton && (
            <ExtractFieldButton
              tooltip={`Extract "${label}" as column`}
              stopPropagation
              onSelect={() => onExtractField?.(fieldPath, label!, data)}
            />
          )}
        </div>
        {isExpanded && !isEmpty && (
          <div>
            {entries.map(([key, value], index) => (
              <JsonNode
                key={key}
                data={value}
                level={level + 1}
                label={key}
                isLast={index === entries.length - 1}
                currentPath={fieldPath}
                onExtractField={onExtractField}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Fallback for other types
  return (
    <div
      className="group relative flex w-full min-w-0 items-start overflow-hidden py-1 pr-8"
      style={{ paddingLeft: indent }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {label && <span className="text-foreground mr-2">{label}:</span>}
      <span className="text-foreground break-all whitespace-pre-wrap">{String(data)}</span>
      {showExtractButton && (
        <ExtractFieldButton
          tooltip={`Extract "${label}" as column`}
          onSelect={() => onExtractField?.(fieldPath, label!, data)}
        />
      )}
    </div>
  );
}

export function JsonTreeViewer({ data, className, onExtractField }: JsonTreeViewerProps) {
  return (
    <div
      className={cn('w-full max-w-full overflow-x-hidden font-sans text-sm break-words', className)}
    >
      <JsonNode data={data} onExtractField={onExtractField} />
    </div>
  );
}
