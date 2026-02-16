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
import { Loader2, AlertCircle } from 'lucide-react';
import { GoogleOAuthButton } from './google-oauth-button';
import { getGoogleConnections, GoogleConnectionSummary } from '@/lib/integrations/google';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface GoogleConnectionSelectProps {
  value?: string;
  onValueChange: (connectionId: string) => void;
  disabled?: boolean;
  allowCreate?: boolean;
}

/**
 * Select component for choosing a Google OAuth connection
 * Shows existing connections or option to create new one
 */
export function GoogleConnectionSelect({
  value,
  onValueChange,
  disabled = false,
  allowCreate = true,
}: GoogleConnectionSelectProps) {
  const [connections, setConnections] = useState<GoogleConnectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateNew, setShowCreateNew] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConnections = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getGoogleConnections();
      setConnections(data);
      
      // If no connections and we just loaded, show create button
      if (data.length === 0 && allowCreate) {
        setShowCreateNew(true);
      }
    } catch (err) {
      console.error('Failed to load Google connections:', err);
      setError(err instanceof Error ? err.message : 'Failed to load connections');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConnections();
  }, []);

  const handleOAuthSuccess = (connectionId: string, email: string) => {
    setShowCreateNew(false);
    loadConnections();
    onValueChange(connectionId);
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading connections...
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  // Show OAuth button if no connections or user clicked "Add new"
  if (showCreateNew) {
    return (
      <div className="space-y-2">
        <GoogleOAuthButton
          onSuccess={handleOAuthSuccess}
          buttonText="Sign in with Google"
        />
        {connections.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowCreateNew(false)}
            className="w-full"
          >
            Use existing connection
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Select
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
      >
        <SelectTrigger>
          <SelectValue placeholder="Select Google account" />
        </SelectTrigger>
        <SelectContent>
          {connections.map((conn) => (
            <SelectItem key={conn.id} value={conn.id}>
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <div className="font-medium">{conn.googleEmail}</div>
                  {conn.googleName && (
                    <div className="text-xs text-muted-foreground">
                      {conn.googleName}
                    </div>
                  )}
                </div>
                {conn.isExpired && (
                  <span className="text-xs text-amber-500">Expired</span>
                )}
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {allowCreate && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowCreateNew(true)}
          className="w-full"
          disabled={disabled}
        >
          + Add Google account
        </Button>
      )}
    </div>
  );
}
