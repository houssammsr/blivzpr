'use client';

import { useState, useMemo } from 'react';
import { Search, Blocks, ArrowRight, Plus } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';

import {
  searchIntegrations,
  getProvider,
  type IntegrationDefinition,
} from '@/lib/integrations/registry';
import { RequestIntegrationDialog } from './request-integration-dialog';
import { Button } from '@/components/ui/button';

interface IntegrationSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectIntegration: (integration: IntegrationDefinition) => void;
}

export function IntegrationSearchDialog({
  open,
  onOpenChange,
  onSelectIntegration,
}: IntegrationSearchDialogProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [requestDialogOpen, setRequestDialogOpen] = useState(false);

  const filteredIntegrations = useMemo(() => {
    const results = searchIntegrations(searchQuery);
    // Filter out Google Slides integration (not ready yet)
    return results.filter(integration => !integration.key.startsWith('google_slides.'));
  }, [searchQuery]);

  const handleSelectIntegration = (integration: IntegrationDefinition) => {
    onSelectIntegration(integration);
    onOpenChange(false);
    setSearchQuery('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px] h-[85vh] flex flex-col p-0">
        <div className="flex flex-col h-full">
          <DialogHeader className="flex-shrink-0 px-6 pt-6 pb-4">
            <DialogTitle className="flex items-center gap-2">
              <Blocks className="h-5 w-5 text-primary" />
              Add Integration
            </DialogTitle>
            <DialogDescription>
              Search for a data point or provider to enrich your data
            </DialogDescription>
          </DialogHeader>

          {/* Search Input */}
          <div className="flex-shrink-0 px-6 pb-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search integrations..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9"
                autoFocus
              />
            </div>
          </div>

          {/* Results */}
          <ScrollArea className="flex-1 px-6 overflow-y-auto">
            <div className="space-y-2 pb-3">
              {filteredIntegrations.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Search className="h-12 w-12 text-muted-foreground/50 mb-4" />
                  <p className="text-sm text-muted-foreground">
                    No integrations found for &quot;{searchQuery}&quot;
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Try searching for &quot;email&quot;, &quot;verify&quot;, or &quot;prospeo&quot;
                  </p>
                </div>
              ) : (
                filteredIntegrations.map(integration => {
                  const provider = getProvider(integration.providerKey);
                  const providerUrl = provider?.website || `https://${integration.providerKey}.com`;
                  const faviconUrl = `https://www.google.com/s2/favicons?domain=${providerUrl}&sz=32`;
                  
                  return (
                    <button
                      key={integration.key}
                      onClick={() => handleSelectIntegration(integration)}
                      className="w-full flex items-center gap-3 p-3 rounded-lg border border-border bg-card hover:bg-accent hover:border-accent-foreground/20 transition-colors text-left group"
                    >
                      {/* Provider Logo */}
                      <div className="flex-shrink-0 w-8 h-8 rounded-md bg-background border border-border flex items-center justify-center overflow-hidden">
                        <img 
                          src={faviconUrl} 
                          alt={provider?.name || integration.providerKey}
                          className="w-5 h-5"
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.style.display = 'none';
                            const parent = target.parentElement;
                            if (parent) {
                              parent.innerHTML = `<svg class="w-4 h-4 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`;
                            }
                          }}
                        />
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-foreground truncate">
                            {integration.name}
                          </span>
                          <span className="text-xs text-muted-foreground flex-shrink-0">by {provider?.name}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                          {integration.description}
                        </p>
                      </div>

                      {/* Arrow */}
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors flex-shrink-0" />
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>

          {/* Footer */}
          <div className="flex-shrink-0 px-6 py-3 border-t flex items-center justify-between gap-3">
            {filteredIntegrations.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {filteredIntegrations.length} integration
                {filteredIntegrations.length !== 1 ? 's' : ''} available
              </p>
            )}
            {!filteredIntegrations.length && <div />}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setRequestDialogOpen(true)}
              className="h-8 text-xs flex-shrink-0"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Request Integration
            </Button>
          </div>
        </div>
      </DialogContent>

      <RequestIntegrationDialog
        open={requestDialogOpen}
        onOpenChange={setRequestDialogOpen}
      />
    </Dialog>
  );
}
