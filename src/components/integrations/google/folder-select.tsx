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
import { Loader2, AlertCircle, Folder } from 'lucide-react';
import { listGoogleFolders } from '@/lib/integrations/google/slides-actions';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface FolderSelectProps {
  connectionId: string;
  value?: string;
  onValueChange: (folderId: string) => void;
  disabled?: boolean;
}

interface GoogleFolder {
  id: string;
  name: string;
}

/**
 * Select component for choosing a Google Drive folder
 */
export function FolderSelect({
  connectionId,
  value,
  onValueChange,
  disabled = false,
}: FolderSelectProps) {
  const [folders, setFolders] = useState<GoogleFolder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFolders = async () => {
    if (!connectionId) return;

    setLoading(true);
    setError(null);

    try {
      const result = await listGoogleFolders(connectionId);

      if (result.success && result.folders) {
        setFolders(result.folders);
        // Default to "My Drive" if no value set
        if (!value && result.folders.length > 0) {
          onValueChange('root');
        }
      } else {
        setError(result.error || 'Failed to load folders');
      }
    } catch (err) {
      console.error('Error loading folders:', err);
      setError(err instanceof Error ? err.message : 'Failed to load folders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFolders();
  }, [connectionId]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading folders...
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
            onClick={loadFolders}
            className="ml-2 h-auto p-0"
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Select value={value || 'root'} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger>
        <SelectValue placeholder="Select a folder" />
      </SelectTrigger>
      <SelectContent>
        {folders.map((folder) => (
          <SelectItem key={folder.id} value={folder.id}>
            <div className="flex items-center gap-2">
              <Folder className="h-4 w-4 text-muted-foreground" />
              <span>{folder.name}</span>
            </div>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
