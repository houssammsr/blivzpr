'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Key, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface ProviderApiKeyRequiredDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  providerName: string;
}

export function ProviderApiKeyRequiredDialog({
  open,
  onOpenChange,
  providerName,
}: ProviderApiKeyRequiredDialogProps) {
  const router = useRouter();

  const handleGoToApiKeys = () => {
    onOpenChange(false);
    router.push('/settings/api-keys');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Key className="h-5 w-5 text-amber-500" />
            {providerName} API Key Missing
          </DialogTitle>
          <DialogDescription>
            Set up your {providerName} API key.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <Button 
            onClick={handleGoToApiKeys} 
            className="w-full gap-2"
            variant="secondary"
          >
            <Key className="h-4 w-4" />
            Set Up API Key
            <ArrowRight className="h-4 w-4 ml-auto" />
          </Button>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
