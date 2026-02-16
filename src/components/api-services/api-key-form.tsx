'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ExternalLink, Eye, EyeOff, Save, Trash } from 'lucide-react';
import { setApiKey, deleteApiKey } from '@/lib/api-services/api-keys';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface ApiKeyFormProps {
  serviceName: string;
  serviceLabel: string;
  placeholder: string;
  apiLink: string;
  isConfigured: boolean;
}

export default function ApiKeyForm({
  serviceName,
  serviceLabel,
  placeholder,
  apiLink,
  isConfigured,
}: ApiKeyFormProps) {
  const [apiKey, setApiKeyValue] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const handleSaveApiKey = async () => {
    if (!apiKey.trim()) {
      toast.error('Please enter a valid API key');
      return;
    }

    setIsSaving(true);

    try {
      const result = await setApiKey(serviceName, apiKey);

      if (result.success) {
        toast.success(result.message);
        setApiKeyValue('');
      } else {
        toast.error(result.message);
      }
    } catch (error: Error | unknown) {
      toast.error(error instanceof Error ? error.message : 'An unexpected error occurred');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteApiKey = async () => {
    setIsDeleting(true);

    try {
      const result = await deleteApiKey(serviceName);

      if (result.success) {
        toast.success(result.message);
        setDialogOpen(false);
      } else {
        toast.error(result.message);
      }
    } catch (error: Error | unknown) {
      toast.error(error instanceof Error ? error.message : 'An unexpected error occurred');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid w-full items-center gap-1.5">
        <Label htmlFor={`${serviceName}-api-key`}>Enter your {serviceLabel} API Key</Label>
        <div className="flex gap-2">
          <div className="relative flex-grow">
            <Input
              id={`${serviceName}-api-key`}
              type={showApiKey ? 'text' : 'password'}
              placeholder={placeholder}
              value={apiKey}
              onChange={e => setApiKeyValue(e.target.value)}
              className="pr-10"
            />
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() => setShowApiKey(!showApiKey)}
              className="absolute top-0 right-0 h-full rounded-l-none"
            >
              {showApiKey ? <EyeOff size={18} /> : <Eye size={18} />}
            </Button>
          </div>
          <Button
            onClick={handleSaveApiKey}
            disabled={isSaving || !apiKey.trim()}
            className="shrink-0"
          >
            {isSaving ? (
              <>
                <div className="border-primary-foreground mr-2 h-4 w-4 animate-spin rounded-full border-2 border-t-transparent" />
                Saving
              </>
            ) : (
              <>
                <Save size={18} className="mr-2" />
                Save
              </>
            )}
          </Button>
        </div>
        <div className="mt-2 flex justify-between">
          <a
            href={apiLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center text-xs text-blue-600 hover:text-blue-800 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
          >
            <ExternalLink size={12} className="mr-1" /> Get your {serviceLabel} API key
          </a>

          {isConfigured && (
            <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive/90 hover:bg-destructive/10 -mr-2"
                >
                  <Trash size={14} className="mr-1" /> Remove
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove API Key</AlertDialogTitle>
                  <AlertDialogDescription>
                    Are you sure you want to remove your {serviceLabel} API key? This action cannot
                    be undone. Features that rely on this service will stop working.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDeleteApiKey}
                    disabled={isDeleting}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {isDeleting ? (
                      <>
                        <div className="border-destructive-foreground mr-2 h-3 w-3 animate-spin rounded-full border-2 border-t-transparent" />
                        Removing...
                      </>
                    ) : (
                      'Remove'
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
    </div>
  );
}
