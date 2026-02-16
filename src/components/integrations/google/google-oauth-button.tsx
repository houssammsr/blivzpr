'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface GoogleOAuthButtonProps {
  onSuccess: (connectionId: string, email: string) => void;
  onError?: (error: string) => void;
  buttonText?: string;
  disabled?: boolean;
}

interface OAuthMessage {
  type: 'GOOGLE_OAUTH_SUCCESS' | 'GOOGLE_OAUTH_ERROR' | 'GOOGLE_OAUTH_RETRY';
  connectionId?: string;
  email?: string;
  error?: string;
}

/**
 * Button component that opens Google OAuth popup
 * Handles the popup flow and communicates results via postMessage
 */
export function GoogleOAuthButton({
  onSuccess,
  onError,
  buttonText = '+ Sign in with Google',
  disabled = false,
}: GoogleOAuthButtonProps) {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    // Listen for messages from OAuth popup
    const handleMessage = (event: MessageEvent<OAuthMessage>) => {
      // Verify origin for security
      if (event.origin !== window.location.origin) {
        return;
      }

      const { type, connectionId, email, error } = event.data;

      if (type === 'GOOGLE_OAUTH_SUCCESS' && connectionId && email) {
        setLoading(false);
        toast({
          title: 'Connected successfully',
          description: `Connected as ${email}`,
        });
        onSuccess(connectionId, email);
      } else if (type === 'GOOGLE_OAUTH_ERROR') {
        setLoading(false);
        const errorMessage = error || 'Failed to connect Google account';
        toast({
          title: 'Connection failed',
          description: errorMessage,
          variant: 'destructive',
        });
        onError?.(errorMessage);
      } else if (type === 'GOOGLE_OAUTH_RETRY') {
        // User clicked retry - we just reset loading state
        setLoading(false);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onSuccess, onError, toast]);

  const handleSignIn = async () => {
    setLoading(true);

    try {
      // Get OAuth URL from server
      const response = await fetch('/api/integrations/google/auth');

      if (!response.ok) {
        throw new Error('Failed to get authorization URL');
      }

      const { url } = await response.json();

      // Calculate popup position (centered on screen)
      const width = 500;
      const height = 600;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;

      // Open OAuth popup
      const popup = window.open(
        url,
        'google-oauth',
        `width=${width},height=${height},left=${left},top=${top},toolbar=no,menubar=no,location=no,status=no`
      );

      if (!popup) {
        throw new Error('Popup blocked. Please allow popups for this site.');
      }

      // Monitor popup closure
      const popupCheckInterval = setInterval(() => {
        if (popup.closed) {
          clearInterval(popupCheckInterval);
          // If popup closed without success message, assume user cancelled
          setLoading(false);
        }
      }, 500);
    } catch (error) {
      console.error('OAuth error:', error);
      setLoading(false);
      toast({
        title: 'Failed to open Google sign-in',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
      onError?.(error instanceof Error ? error.message : 'Unknown error');
    }
  };

  return (
    <Button
      onClick={handleSignIn}
      disabled={disabled || loading}
      variant="outline"
      className="w-full"
    >
      {loading ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Connecting...
        </>
      ) : (
        <>
          <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24">
            <path
              fill="currentColor"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="currentColor"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="currentColor"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="currentColor"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          {buttonText}
        </>
      )}
    </Button>
  );
}
