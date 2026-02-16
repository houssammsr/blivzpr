'use client';

import { forwardRef, useImperativeHandle, useState } from 'react';
import { IHeaderParams } from 'ag-grid-community';
import {
  ChevronDownIcon,
  CopyPlusIcon,
  SquareFunctionIcon,
  PlusIcon,
  BracesIcon,
  BrainCircuit,
  Type,
  Globe,
  Blocks,
  BotMessageSquare,
  ScanLine,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FormulaColumnDialog } from './formula';
import { CreateColumnDialog } from './create-column-dialog';
import { RavenResearchDialog } from './raven/raven-research-dialog';
import { AiTextDialog } from './ai-text/ai-text-dialog';
import { ScrapeAnswerDialog } from './scrape-answer/scrape-answer-dialog';
import { HttpApiDialog } from './http-api/http-api-dialog';
import { IntegrationSearchDialog } from './integrations/integration-search-dialog';
import { IntegrationActionDialog } from './integrations/integration-action-dialog';
import { GoogleSlidesDialog } from './integrations/google-slides-dialog';
import type { IntegrationDefinition } from '@/lib/integrations/registry';
import type { ListColumn } from '@/db/schema';

interface AddColumnHeaderProps extends IHeaderParams {
  listId?: string;
  availableColumns?: Array<{
    key: string;
    label: string;
    excelRef: string;
  }>;
  fullColumns?: ListColumn[]; // Full column data for conditional evaluation
  onCreateFormulaColumn?: (columnName: string, formula: string) => Promise<void>;
  previewRows?: Array<{ id: string } & Record<string, any>>;
  rowsForResearch?: Array<{ id: string; data: Record<string, any> }>;
  onResearchComplete?: () => void;
}

export const AddColumnHeader = forwardRef<any, AddColumnHeaderProps>((props, ref) => {
  // AG Grid passes headerComponentParams in the props, so we need to extract them
  const headerComponentParams = (props as any).headerComponentParams as
    | AddColumnHeaderProps
    | undefined;
  const {
    listId,
    availableColumns = [],
    fullColumns = [],
    onCreateFormulaColumn,
    previewRows = [],
    rowsForResearch = [],
    onResearchComplete,
  } = (headerComponentParams ?? props) as AddColumnHeaderProps;

  const [formulaDialogOpen, setFormulaDialogOpen] = useState(false);
  const [textColumnDialogOpen, setTextColumnDialogOpen] = useState(false);
  const [multiTextColumnDialogOpen, setMultiTextColumnDialogOpen] = useState(false);
  const [ravenDialogOpen, setRavenDialogOpen] = useState(false);
  const [aiTextDialogOpen, setAiTextDialogOpen] = useState(false);
  const [scrapeAnswerDialogOpen, setScrapeAnswerDialogOpen] = useState(false);
  const [httpApiDialogOpen, setHttpApiDialogOpen] = useState(false);
  const [integrationSearchOpen, setIntegrationSearchOpen] = useState(false);
  const [selectedIntegration, setSelectedIntegration] = useState<IntegrationDefinition | null>(null);
  const [integrationActionOpen, setIntegrationActionOpen] = useState(false);

  // Expose methods that AG Grid might call
  useImperativeHandle(ref, () => ({
    refresh: () => {
      // Called when the header needs to refresh
      return true;
    },
  }));

  const handleAddTextColumn = () => {
    setTextColumnDialogOpen(true);
  };

  const handleAddMultiTextColumn = () => {
    setMultiTextColumnDialogOpen(true);
  };

  const handleAddFormulaColumn = () => {
    setFormulaDialogOpen(true);
  };

  const handleAddRavenResearch = () => {
    setRavenDialogOpen(true);
  };

  const handleAddAiText = () => {
    setAiTextDialogOpen(true);
  };

  const handleAddScrapeAnswer = () => {
    setScrapeAnswerDialogOpen(true);
  };

  const handleAddHttpApi = () => {
    setHttpApiDialogOpen(true);
  };

  const handleAddIntegration = () => {
    setIntegrationSearchOpen(true);
  };

  const handleSelectIntegration = (integration: IntegrationDefinition) => {
    setSelectedIntegration(integration);
    setIntegrationSearchOpen(false);
    setIntegrationActionOpen(true);
  };


  const handleCreateFormulaColumn = async (columnName: string, formula: string) => {
    if (onCreateFormulaColumn) {
      await onCreateFormulaColumn(columnName, formula);
    } else {
      console.log('Create Formula Column:', { columnName, formula });
      // TODO: Default implementation or show error
    }
  };

  return (
    <>
      <div className="flex h-full items-center justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 gap-1">
              <PlusIcon size={14} className="opacity-60" aria-hidden="true" />
              Add Column
              <ChevronDownIcon className="-me-1 opacity-60" size={14} aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={handleAddTextColumn}>
                <Type size={16} className="opacity-60" aria-hidden="true" />
                Text Column
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleAddMultiTextColumn}>
                <BracesIcon size={16} className="opacity-60" aria-hidden="true" />
                Multi-text Col
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={handleAddRavenResearch}>
                <BrainCircuit size={16} className="opacity-60" aria-hidden="true" />
                AI Research
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleAddScrapeAnswer}>
                <ScanLine size={16} className="opacity-60" aria-hidden="true" />
                Scrape & Answer
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleAddAiText}>
                <BotMessageSquare size={16} className="opacity-60" aria-hidden="true" />
                AI Text
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={handleAddIntegration}>
                <Blocks size={16} className="opacity-60" aria-hidden="true" />
                Integrations
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleAddHttpApi}>
                <Globe size={16} className="opacity-60" aria-hidden="true" />
                HTTP API
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleAddFormulaColumn}>
                <SquareFunctionIcon size={16} className="opacity-60" aria-hidden="true" />
                Formula
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Formula Column Dialog */}
      {listId && (
        <FormulaColumnDialog
          open={formulaDialogOpen}
          onOpenChange={setFormulaDialogOpen}
          listId={listId}
          columns={availableColumns}
          onCreateColumn={handleCreateFormulaColumn}
          previewRows={previewRows}
        />
      )}

      {/* Text Column Dialog */}
      {listId && (
        <CreateColumnDialog
          open={textColumnDialogOpen}
          onOpenChange={setTextColumnDialogOpen}
          listId={listId}
          columnType="string"
          title="Create Text Column"
          description="Create a new text column for single-line text values."
        />
      )}

      {/* Multi-text Column Dialog */}
      {listId && (
        <CreateColumnDialog
          open={multiTextColumnDialogOpen}
          onOpenChange={setMultiTextColumnDialogOpen}
          listId={listId}
          columnType="jsonb"
          title="Create Multi-text Column"
          description="Create a new multi-text column for structured data and JSON objects."
        />
      )}

      {/* Raven Research Dialog */}
      {listId && (
        <RavenResearchDialog
          open={ravenDialogOpen}
          onOpenChange={setRavenDialogOpen}
          listId={listId}
          columns={availableColumns}
          availableColumns={fullColumns}
          rows={rowsForResearch}
          onResearchComplete={onResearchComplete}
          onSwitchToScrapeAnswer={() => {
            setRavenDialogOpen(false);
            setScrapeAnswerDialogOpen(true);
          }}
        />
      )}

      {/* AI Text Dialog */}
      {listId && (
        <AiTextDialog
          open={aiTextDialogOpen}
          onOpenChange={setAiTextDialogOpen}
          listId={listId}
          columns={availableColumns}
          availableColumns={fullColumns}
          rows={rowsForResearch}
          onTextComplete={onResearchComplete}
        />
      )}

      {/* Scrape & Answer Dialog */}
      {listId && (
        <ScrapeAnswerDialog
          open={scrapeAnswerDialogOpen}
          onOpenChange={setScrapeAnswerDialogOpen}
          listId={listId}
          columns={availableColumns}
          availableColumns={fullColumns}
          rows={rowsForResearch}
          onScrapeComplete={onResearchComplete}
        />
      )}

      {listId && (
        <HttpApiDialog
          open={httpApiDialogOpen}
          onOpenChange={setHttpApiDialogOpen}
          listId={listId}
          columns={fullColumns.map((col: ListColumn) => ({ key: col.key, name: col.name }))}
          availableColumns={fullColumns}
          rows={rowsForResearch.map((row: { id: string; data: Record<string, any> }, index: number) => ({
            id: row.id,
            rowIndex: index,
            data: (row.data || {}) as Record<string, unknown>,
          }))}
        />
      )}

      {/* Integration Search Dialog */}
      <IntegrationSearchDialog
        open={integrationSearchOpen}
        onOpenChange={setIntegrationSearchOpen}
        onSelectIntegration={handleSelectIntegration}
      />

      {/* Integration Action Dialog - Route to custom dialogs for specific integrations */}
      {listId && selectedIntegration && (
        <>
          {selectedIntegration.key === 'google_slides.create_presentation' ? (
            <GoogleSlidesDialog
              open={integrationActionOpen}
              onOpenChange={(open) => {
                setIntegrationActionOpen(open);
                if (!open) setSelectedIntegration(null);
              }}
              listId={listId}
              columns={fullColumns.map((col: ListColumn) => ({ key: col.key, name: col.name }))}
              rows={rowsForResearch.map((row: { id: string; data: Record<string, any> }, index: number) => ({
                id: row.id,
                rowIndex: index,
                data: (row.data || {}) as Record<string, unknown>,
              }))}
              onComplete={onResearchComplete}
            />
          ) : (
            <IntegrationActionDialog
              open={integrationActionOpen}
              onOpenChange={(open) => {
                setIntegrationActionOpen(open);
                if (!open) setSelectedIntegration(null);
              }}
              integration={selectedIntegration}
              listId={listId}
              columns={fullColumns.map((col: ListColumn) => ({ key: col.key, name: col.name }))}
              rows={rowsForResearch.map((row: { id: string; data: Record<string, any> }, index: number) => ({
                id: row.id,
                rowIndex: index,
                data: (row.data || {}) as Record<string, unknown>,
              }))}
              onComplete={onResearchComplete}
            />
          )}
        </>
      )}
    </>
  );
});

AddColumnHeader.displayName = 'AddColumnHeader';
