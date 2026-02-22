'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface HubSpotOAuthButtonProps {
  onSuccess: (connectionId: string, portal: string) => void;
  onError?: (error: string) => void;
  buttonText?: string;
  disabled?: boolean;
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

interface OAuthMessage {
  type: 'HUBSPOT_OAUTH_SUCCESS' | 'HUBSPOT_OAUTH_ERROR';
  connectionId?: string;
  portal?: string;
  error?: string;
}

/**
 * Button component that opens HubSpot OAuth popup
 */
export function HubSpotOAuthButton({
  onSuccess,
  onError,
  buttonText = 'Connect HubSpot',
  disabled = false,
  variant = 'outline',
  size = 'default',
}: HubSpotOAuthButtonProps) {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    const handleMessage = (event: MessageEvent<OAuthMessage>) => {
      if (event.origin !== window.location.origin) return;

      const { type, connectionId, portal, error } = event.data;

      if (type === 'HUBSPOT_OAUTH_SUCCESS' && connectionId && portal) {
        setLoading(false);
        toast({
          title: 'Connected successfully',
          description: `Connected to ${portal}`,
        });
        onSuccess(connectionId, portal);
      } else if (type === 'HUBSPOT_OAUTH_ERROR') {
        setLoading(false);
        const errorMessage = error || 'Failed to connect HubSpot';
        toast({
          title: 'Connection failed',
          description: errorMessage,
          variant: 'destructive',
        });
        onError?.(errorMessage);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onSuccess, onError, toast]);

  const handleConnect = async () => {
    setLoading(true);

    try {
      const response = await fetch('/api/integrations/hubspot/auth');

      if (!response.ok) {
        throw new Error('Failed to get authorization URL');
      }

      const { url } = await response.json();

      // Open OAuth popup
      const width = 600;
      const height = 700;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;

      const popup = window.open(
        url,
        'hubspot-oauth',
        `width=${width},height=${height},left=${left},top=${top},toolbar=no,menubar=no`
      );

      if (!popup) {
        throw new Error('Popup blocked. Please allow popups for this site.');
      }

      // Monitor popup
      const checkInterval = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkInterval);
          setLoading(false);
        }
      }, 500);
    } catch (error) {
      setLoading(false);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      toast({
        title: 'Failed to connect',
        description: errorMessage,
        variant: 'destructive',
      });
      onError?.(errorMessage);
    }
  };

  return (
    <Button
      onClick={handleConnect}
      disabled={disabled || loading}
      variant={variant}
      size={size}
    >
      {loading ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Connecting...
        </>
      ) : (
        <>
          {/* HubSpot sprocket icon */}
          <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.984 2.21 2.21 0 00-4.42 0c0 .873.517 1.625 1.257 1.984v2.846a6.018 6.018 0 00-2.906 1.312L6.39 3.97a2.274 2.274 0 00.093-.608 2.226 2.226 0 10-.94 1.818l6.844 5.235a6.035 6.035 0 00-.807 3.01 6.02 6.02 0 00.94 3.218l-2.14 2.14a2.12 2.12 0 00-.638-.104 2.138 2.138 0 102.138 2.138c0-.224-.04-.438-.104-.638l2.115-2.115a6.017 6.017 0 009.063-5.639 6.035 6.035 0 00-4.79-5.495zm-1.096 9.218a3.562 3.562 0 110-7.125 3.562 3.562 0 010 7.125z" />
          </svg>
          {buttonText}
        </>
      )}
    </Button>
  );
}
