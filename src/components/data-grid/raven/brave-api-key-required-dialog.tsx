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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Search, Globe, Key, ArrowRight, Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface BraveApiKeyRequiredDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSwitchToScrapeAnswer: () => void;
}

export function BraveApiKeyRequiredDialog({
  open,
  onOpenChange,
  onSwitchToScrapeAnswer,
}: BraveApiKeyRequiredDialogProps) {
  const router = useRouter();

  const handleGoToApiKeys = () => {
    onOpenChange(false);
    router.push('/settings/api-keys');
  };

  const handleUseScrapeAnswer = () => {
    onOpenChange(false);
    onSwitchToScrapeAnswer();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Key className="h-5 w-5 text-amber-500" />
            Brave API Key Required
          </DialogTitle>
          <DialogDescription>
            AI Research uses Brave Search to find relevant URLs to scrape.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">

          {/* API Key Button */}
          <Button 
            onClick={handleGoToApiKeys} 
            className="w-full gap-2"
            variant="outline"
          >
            <Key className="h-4 w-4" />
            Set Up Brave API Key
            <ArrowRight className="h-4 w-4 ml-auto" />
          </Button>

          {/* Alternative - Scrape & Answer (highlighted) */}
          <Alert className="border-primary/50 bg-primary/5">
            <Sparkles className="h-4 w-4 text-primary" />
            <AlertTitle className="text-primary font-semibold">
              Already have a website or domain?
            </AlertTitle>
            <AlertDescription className="mt-2 space-y-3">
              <p className="text-sm text-muted-foreground">
                If you already have the website or domain where the data exists, use{' '}
                <span className="font-medium text-foreground">Scrape & Answer</span> instead.
                It extracts information directly from specific URLs without needing a Brave API key.
              </p>
              <Button 
                onClick={handleUseScrapeAnswer} 
                variant="outline"
                className="w-full gap-2 border-primary/30 hover:bg-primary/10"
              >
                <Globe className="h-4 w-4" />
                Use Scrape & Answer
                <ArrowRight className="h-4 w-4 ml-auto" />
              </Button>
            </AlertDescription>
          </Alert>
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
