'use client';

import { useState, useEffect } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Loader2, AlertCircle, FileText, ExternalLink } from 'lucide-react';
import { listGooglePresentations } from '@/lib/integrations/google/slides-actions';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { formatDistanceToNow } from 'date-fns';

interface PresentationSelectProps {
  connectionId: string;
  value?: string;
  onValueChange: (presentationId: string, presentationName: string) => void;
  disabled?: boolean;
}

interface Presentation {
  id: string;
  name: string;
  thumbnailUrl?: string;
  modifiedTime: string;
}

/**
 * Select component for choosing a Google Slides presentation template
 */
export function PresentationSelect({
  connectionId,
  value,
  onValueChange,
  disabled = false,
}: PresentationSelectProps) {
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPresentations = async () => {
    if (!connectionId) return;

    setLoading(true);
    setError(null);

    try {
      const result = await listGooglePresentations(connectionId);

      if (result.success && result.presentations) {
        setPresentations(result.presentations);
      } else {
        setError(result.error || 'Failed to load presentations');
      }
    } catch (err) {
      console.error('Error loading presentations:', err);
      setError(err instanceof Error ? err.message : 'Failed to load presentations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPresentations();
  }, [connectionId]);

  const handleValueChange = (presentationId: string) => {
    const presentation = presentations.find((p) => p.id === presentationId);
    if (presentation) {
      onValueChange(presentationId, presentation.name);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading presentations...
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          {error}
          <Button
            variant="link"
            size="sm"
            onClick={loadPresentations}
            className="ml-2 h-auto p-0"
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (presentations.length === 0) {
    return (
      <Alert>
        <FileText className="h-4 w-4" />
        <AlertDescription>
          No presentations found in your Google Drive.{' '}
          <a
            href="https://slides.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline inline-flex items-center gap-1"
          >
            Create one in Google Slides <ExternalLink className="h-3 w-3" />
          </a>
        </AlertDescription>
      </Alert>
    );
  }

  const selectedPresentation = presentations.find((p) => p.id === value);

  return (
    <div className="space-y-2">
      <Select value={value} onValueChange={handleValueChange} disabled={disabled}>
        <SelectTrigger>
          <SelectValue placeholder="Select a template presentation" />
        </SelectTrigger>
        <SelectContent>
          {presentations.map((presentation) => (
            <SelectItem key={presentation.id} value={presentation.id}>
              <div className="flex items-start gap-2 py-1">
                {presentation.thumbnailUrl && (
                  <img
                    src={presentation.thumbnailUrl}
                    alt={presentation.name}
                    className="h-8 w-12 object-cover rounded border"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{presentation.name}</div>
                  <div className="text-xs text-muted-foreground">
                    Modified {formatDistanceToNow(new Date(presentation.modifiedTime), { addSuffix: true })}
                  </div>
                </div>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {selectedPresentation && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <FileText className="h-3 w-3" />
          <span className="truncate">{selectedPresentation.name}</span>
          <a
            href={`https://docs.google.com/presentation/d/${selectedPresentation.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto text-primary hover:underline inline-flex items-center gap-1"
          >
            View <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}
    </div>
  );
}
