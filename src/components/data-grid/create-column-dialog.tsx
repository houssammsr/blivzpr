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
import { createBasicColumn } from '@/lib/data-grid/actions';
import { toast } from 'sonner';

interface CreateColumnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  columnType: 'string' | 'jsonb';
  title: string;
  description: string;
}

export function CreateColumnDialog({
  open,
  onOpenChange,
  listId,
  columnType,
  title,
  description,
}: CreateColumnDialogProps) {
  const [columnName, setColumnName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async () => {
    if (!columnName.trim()) {
      toast.error('Please enter a column name');
      return;
    }

    setIsCreating(true);
    try {
      toast.loading('Creating column...', { id: 'create-column' });

      const result = await createBasicColumn(listId, columnName.trim(), columnType);

      if (result.success) {
        toast.success(`Column "${columnName}" created successfully`, { id: 'create-column' });
        setColumnName('');
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Failed to create column', { id: 'create-column' });
      }
    } catch (error) {
      console.error('Error creating column:', error);
      toast.error('An unexpected error occurred', { id: 'create-column' });
    } finally {
      setIsCreating(false);
    }
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (!isCreating) {
      onOpenChange(newOpen);
      if (!newOpen) {
        setColumnName('');
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label htmlFor="column-name" className="text-right">
              Name
            </Label>
            <Input
              id="column-name"
              value={columnName}
              onChange={(e) => setColumnName(e.target.value)}
              className="col-span-3"
              placeholder="Enter column name"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleCreate();
                }
              }}
              disabled={isCreating}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isCreating}
          >
            Cancel
          </Button>
          <Button type="button" onClick={handleCreate} disabled={isCreating || !columnName.trim()}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
