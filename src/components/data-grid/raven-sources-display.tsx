'use client';

import { ExternalLink, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useState } from 'react';

interface Source {
  title?: string;
  url?: string;
  score?: number;  // Falcon relevance score (0-1)
}

interface RavenData {
  value: string;
  sources: Source[];
}

interface RavenSourcesDisplayProps {
  data: RavenData | unknown;
  onExtractField?: (fieldPath: string, fieldName: string, value: unknown) => void;
  showScore?: boolean;  // Show relevance score (for Falcon columns)
}

function truncateTitle(title?: string, maxLength: number = 60): string {
  if (!title) return 'Unknown source';
  if (title.length <= maxLength) return title;
  return title.substring(0, maxLength) + '...';
}

function getFaviconUrl(url?: string): string {
  try {
    const domain = url ? new URL(url).hostname : 'google.com';
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=16`;
  } catch {
    return `https://www.google.com/s2/favicons?domain=google.com&sz=16`;
  }
}

export function RavenSourcesDisplay({ data, onExtractField, showScore = false }: RavenSourcesDisplayProps) {
  const [hoveredValue, setHoveredValue] = useState(false);
  const [hoveredSources, setHoveredSources] = useState(false);

  // Check if data has the expected raven structure
  const isRavenData = data && typeof data === 'object' && 'value' in data && 'sources' in data;
  
  if (!isRavenData) {
    return (
      <div className="text-muted-foreground text-sm">
        No enriched data available
      </div>
    );
  }

  const ravenData = data as RavenData;
  const { value, sources } = ravenData;

  // Normalize sources to avoid runtime errors if title/url/score are missing
  const normalizedSources: Array<{ title: string; url: string; score?: number }> = Array.isArray(sources)
    ? sources
        .filter((s: any) => !!s)
        .map((s: any) => {
          const url = typeof s?.url === 'string' ? s.url : '';
          let title = typeof s?.title === 'string' ? s.title : '';
          const score = typeof s?.score === 'number' ? s.score : undefined;
          if (!title) {
            try {
              if (url) title = new URL(url).hostname;
            } catch {
              // ignore
            }
          }
          if (!title) title = 'Unknown source';
          return { title, url, score };
        })
    : [];

  return (
    <div className="w-full max-w-full min-w-0 space-y-4 overflow-hidden">
      {/* Enriched Value */}
      <div className="w-full max-w-full min-w-0">
        <h4 className="text-sm font-medium text-foreground mb-2">Enriched Value</h4>
        <div 
          className="group relative rounded-md p-0 text-sm pr-8 w-full max-w-full min-w-0 overflow-hidden break-words"
          onMouseEnter={() => setHoveredValue(true)}
          onMouseLeave={() => setHoveredValue(false)}
        >
          <div className="w-full max-w-full min-w-0 break-words whitespace-pre-wrap">
            {value || 'No value available'}
          </div>
          {onExtractField && hoveredValue && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  className="absolute top-0 right-2 h-6 w-6 p-0 opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => onExtractField('value', 'Enriched Value', value)}
                >
                  <Plus className="h-3 w-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">Extract &quot;Enriched Value&quot; as column</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Sources */}
      {normalizedSources.length > 0 && (
        <div className="w-full max-w-full min-w-0">
          <div 
            className="group relative flex items-center gap-2 mb-2 pr-8 w-full max-w-full min-w-0"
            onMouseEnter={() => setHoveredSources(true)}
            onMouseLeave={() => setHoveredSources(false)}
          >
            <h4 className="text-sm font-medium text-foreground">
              Sources ({normalizedSources.length})
            </h4>
            {onExtractField && hoveredSources && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="absolute top-0 right-2 h-6 w-6 p-0 opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={() => onExtractField('sources', 'Sources', sources)}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="left">Extract &quot;Sources&quot; as column</TooltipContent>
              </Tooltip>
            )}
          </div>
          <ScrollArea className="max-h-96">
            <div className="space-y-2 w-full max-w-full min-w-0">
              {normalizedSources.map((source, index) => (
                <div
                  key={index}
                  className="flex items-center gap-3 py-2 w-full max-w-full min-w-0"
                >
                  {/* Favicon */}
                  <img
                    src={getFaviconUrl(source.url)}
                    alt=""
                    className="w-4 h-4 flex-shrink-0"
                    onError={(e) => {
                      // Fallback to a generic icon if favicon fails
                      (e.target as HTMLImageElement).src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTYiIGhlaWdodD0iMTYiIHZpZXdCb3g9IjAgMCAxNiAxNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTggMTRBNiA2IDAgMSAwIDggMmE2IDYgMCAwIDAgMCAxMloiIGZpbGw9IiM5CA5CA9CCIvPgo8L3N2Zz4K';
                    }}
                  />
                  
                  {/* Title and Link */}
                  <div className="flex-1 min-w-0 overflow-hidden">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-foreground hover:text-primary font-medium flex items-center gap-1 group w-full max-w-full min-w-0"
                    >
                      <span className="truncate flex-1 min-w-0">
                        {truncateTitle(source.title)}
                      </span>
                      <ExternalLink className="w-3 h-3 flex-shrink-0 opacity-50 group-hover:opacity-100" />
                    </a>
                    {/* Relevance Score (Falcon only) */}
                    {showScore && source.score !== undefined && (
                      <div className="text-xs text-muted-foreground mt-0.5">
                        Relevance: {(source.score * 100).toFixed(0)}%
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>
      )}
    </div>
  );
}
