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
import { Search, Key, ArrowRight, Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface TavilyApiKeyRequiredDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSwitchToBrave: () => void;
}

export function TavilyApiKeyRequiredDialog({
  open,
  onOpenChange,
  onSwitchToBrave,
}: TavilyApiKeyRequiredDialogProps) {
  const router = useRouter();

  const handleGoToApiKeys = () => {
    onOpenChange(false);
    router.push('/settings/api-keys');
  };

  const handleUseBrave = () => {
    onOpenChange(false);
    onSwitchToBrave();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Key className="h-5 w-5 text-amber-500" />
            Tavily API Key Required
          </DialogTitle>
          <DialogDescription>
            AI Research with Tavily requires a Tavily API key for web search and content extraction.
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
            Set Up Tavily API Key
            <ArrowRight className="h-4 w-4 ml-auto" />
          </Button>

          {/* Alternative - Brave Search */}
          <Alert className="border-primary/50 bg-primary/5">
            <Sparkles className="h-4 w-4 text-primary" />
            <AlertTitle className="text-primary font-semibold">
              Already have a Brave Search API key?
            </AlertTitle>
            <AlertDescription className="mt-2 space-y-3">
              <p className="text-sm text-muted-foreground">
                You can use{' '}
                <span className="font-medium text-foreground">Brave Search + Crawl4AI</span> instead.
                It uses Brave for web search and Crawl4AI for page scraping.
              </p>
              <Button
                onClick={handleUseBrave}
                variant="outline"
                className="w-full gap-2 border-primary/30 hover:bg-primary/10"
              >
                <Search className="h-4 w-4" />
                Use Brave Search + Crawl4AI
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
