'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Send } from 'lucide-react';
import { createIntegrationRequest } from '@/lib/integrations/request-actions';
import { toast } from 'sonner';

interface RequestIntegrationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RequestIntegrationDialog({
  open,
  onOpenChange,
}: RequestIntegrationDialogProps) {
  const [integrationName, setIntegrationName] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!integrationName.trim()) {
      toast.error('Please enter an integration name');
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await createIntegrationRequest(integrationName, description);

      if (result.success) {
        toast.success('Request submitted! We\'ll add it in a couple of hours.');
        setIntegrationName('');
        setDescription('');
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Failed to submit request');
      }
    } catch (error) {
      toast.error('Failed to submit request');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Request Integration</DialogTitle>
          <DialogDescription>
            We&apos;re adding integrations based on your requests and needs. Tell us what integration you&apos;re looking for and we&apos;ll add it in a couple of hours.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="integration-name">
              Integration Name <span className="text-red-500">*</span>
            </Label>
            <Input
              id="integration-name"
              placeholder="e.g., Hunter.io, Clearbit, Apollo.io"
              value={integrationName}
              onChange={(e) => setIntegrationName(e.target.value)}
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">
              Additional Details <span className="text-muted-foreground text-xs">(Optional)</span>
            </Label>
            <Textarea
              id="description"
              placeholder="What do you want to do with this integration?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Submitting...
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" />
                Submit Request
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
