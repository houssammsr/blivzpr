'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { Loader2, Zap, Plus, AlertCircle, Check, Play, PlayCircle, Filter } from 'lucide-react';
import { toast } from 'sonner';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ConditionalFormulaBuilder } from '@/components/data-grid/conditional/conditional-formula-builder';
import { evaluateConditionOnRows, validateConditionalFormula } from '@/lib/conditional/evaluate-condition';
import type { ListColumn } from '@/db/schema';

import { ColumnMappingSelect, type ColumnMapping } from './column-mapping-select';
import {
  type IntegrationDefinition,
  getProvider,
} from '@/lib/integrations/registry';
import {
  listIntegrationConnectionsByProvider,
  createIntegrationConnection,
  type IntegrationConnectionPublic,
} from '@/lib/integrations/connection-actions';
import { createIntegrationColumn } from '@/lib/integrations/column-actions';
import { getSlackConnections } from '@/lib/integrations/slack/connection-actions';
import { getHubSpotConnections } from '@/lib/integrations/hubspot/connection-actions';
import { getGoogleConnections } from '@/lib/integrations/google/connection-actions';
import { SlackOAuthButton } from '@/components/integrations/slack/slack-oauth-button';
import { HubSpotOAuthButton } from '@/components/integrations/hubspot/hubspot-oauth-button';
import { submitEnrichmentJob, getWebSocketUrl } from '@/lib/aws-enrichment-client';
import { InsufficientCreditsDialog } from '../insufficient-credits-dialog';
import { checkEnrichmentCredits, reserveEnrichmentCredits, type CreditCheckResult } from '@/lib/credits/enrichment-credits';
import { requiresCredits } from '@/lib/credits/credit-costs';

interface IntegrationActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  integration: IntegrationDefinition;
  listId: string;
  columns: Array<{ key: string; name: string }>;
  rows: Array<{ id: string; rowIndex: number; data: Record<string, unknown> }>;
  selectedRowIds?: string[];
  onComplete?: () => void;
}

export function IntegrationActionDialog({
  open,
  onOpenChange,
  integration,
  listId,
  columns,
  rows,
  selectedRowIds,
  onComplete,
}: IntegrationActionDialogProps) {
  const provider = getProvider(integration.providerKey);

  // State
  const [columnName, setColumnName] = useState(integration.name);
  const [connections, setConnections] = useState<IntegrationConnectionPublic[]>([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>('');
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [inputMappings, setInputMappings] = useState<Record<string, ColumnMapping | null>>({});
  
  // Inline connection creation
  const [showInlineCreate, setShowInlineCreate] = useState(false);
  const [inlineConnectionName, setInlineConnectionName] = useState('');
  const [inlineApiKey, setInlineApiKey] = useState('');
  const [creatingConnection, setCreatingConnection] = useState(false);
  
  // Credit check state
  const [showInsufficientCreditsDialog, setShowInsufficientCreditsDialog] = useState(false);
  const [creditCheckResult, setCreditCheckResult] = useState<CreditCheckResult | null>(null);

  // Submission
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  // Conditional runs state
  const [conditionalEnabled, setConditionalEnabled] = useState(false);
  const [conditionalFormula, setConditionalFormula] = useState('');
  const [showConditional, setShowConditional] = useState(false);

  // Sample rows for column mapping preview
  const sampleRows = useMemo(() => {
    return rows.slice(0, 5).map(r => r.data);
  }, [rows]);

  // Available columns for conditional formula (convert to ListColumn format)
  const availableColumns = useMemo(() => {
    return columns.map(col => ({
      key: col.key,
      name: col.name,
    })) as ListColumn[];
  }, [columns]);

  // Validate conditional formula
  const isConditionalValid = useMemo(() => {
    if (!conditionalEnabled || !conditionalFormula.trim()) return false;
    const res = validateConditionalFormula(conditionalFormula, availableColumns);
    return res.isValid;
  }, [conditionalEnabled, conditionalFormula, availableColumns]);

  // Filter rows based on conditional formula
  const filteredRowsForConditional = useMemo(() => {
    if (!conditionalEnabled || !conditionalFormula.trim() || !isConditionalValid) {
      return rows;
    }
    
    const rowsWithData = rows.map((row) => ({
      id: row.id,
      data: row.data,
      rowIndex: row.rowIndex,
    }));
    
    const evaluation = evaluateConditionOnRows(
      conditionalFormula,
      rowsWithData,
      availableColumns
    );
    
    return evaluation.passedRows.map(r => rows.find(row => row.id === r.id)!).filter(Boolean);
  }, [conditionalEnabled, conditionalFormula, isConditionalValid, rows, availableColumns]);

  // Preview rows for conditional builder (first 10)
  const previewRows = useMemo(() => {
    return rows.slice(0, 10).map((row) => ({
      id: row.id,
      data: row.data as Record<string, unknown>,
    }));
  }, [rows]);

  // Load connections on mount
  useEffect(() => {
    if (open) {
      loadConnections();
    }
  }, [open, integration.providerKey]);

  const isOAuthProvider = provider?.authType === 'oauth';

  const loadConnections = async () => {
    setLoadingConnections(true);
    try {
      let loadedConnections: IntegrationConnectionPublic[] = [];
      
      if (isOAuthProvider) {
        // Load OAuth connections based on provider
        if (integration.providerKey === 'slack') {
          const slackConns = await getSlackConnections();
          loadedConnections = slackConns.map(c => ({
            id: c.id,
            name: c.name,
            providerKey: 'slack',
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.createdAt.toISOString(),
          }));
        } else if (integration.providerKey === 'hubspot') {
          const hubspotConns = await getHubSpotConnections();
          loadedConnections = hubspotConns.map(c => ({
            id: c.id,
            name: c.name,
            providerKey: 'hubspot',
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.createdAt.toISOString(),
          }));
        } else if (integration.providerKey === 'google_sheets' || integration.providerKey === 'gmail') {
          const googleConns = await getGoogleConnections();
          loadedConnections = googleConns.map(c => ({
            id: c.id,
            name: c.googleEmail,
            providerKey: integration.providerKey,
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.createdAt.toISOString(),
          }));
        }
      } else {
        // Load API key connections
        const result = await listIntegrationConnectionsByProvider(integration.providerKey);
        if (result.success) {
          loadedConnections = result.connections;
        }
      }
      
      setConnections(loadedConnections);
      if (loadedConnections.length > 0 && !selectedConnectionId) {
        setSelectedConnectionId(loadedConnections[0].id);
      }
    } catch (error) {
      console.error('Failed to load connections:', error);
    } finally {
      setLoadingConnections(false);
    }
  };

  const handleCreateInlineConnection = async () => {
    if (!inlineConnectionName.trim() || !inlineApiKey.trim()) {
      toast.error('Please fill in all fields');
      return;
    }

    setCreatingConnection(true);
    try {
      const result = await createIntegrationConnection({
        providerKey: integration.providerKey,
        name: inlineConnectionName.trim(),
        apiKey: inlineApiKey.trim(),
      });

      if (result.success) {
        toast.success('Connection created');
        setConnections(prev => [...prev, result.connection]);
        setSelectedConnectionId(result.connection.id);
        setShowInlineCreate(false);
        setInlineConnectionName('');
        setInlineApiKey('');
      } else {
        toast.error(result.error || 'Failed to create connection');
      }
    } catch (error) {
      toast.error('Failed to create connection');
    } finally {
      setCreatingConnection(false);
    }
  };

  const handleInputMappingChange = (inputKey: string, mapping: ColumnMapping | null) => {
    setInputMappings(prev => ({
      ...prev,
      [inputKey]: mapping,
    }));
  };

  // Check if all required inputs are mapped
  const allRequiredMapped = useMemo(() => {
    return integration.inputs
      .filter(input => input.required)
      .every(input => inputMappings[input.key] != null);
  }, [integration.inputs, inputMappings]);

  // Determine which rows to process (apply both selection and conditional filtering)
  const rowsToProcess = useMemo(() => {
    const baseRows = selectedRowIds && selectedRowIds.length > 0
      ? rows.filter(r => selectedRowIds.includes(r.id))
      : rows;
    
    // Apply conditional filtering
    if (conditionalEnabled && filteredRowsForConditional.length < rows.length) {
      return baseRows.filter(r => filteredRowsForConditional.some(fr => fr.id === r.id));
    }
    return baseRows;
  }, [rows, selectedRowIds, conditionalEnabled, filteredRowsForConditional]);

  const canSubmit = selectedConnectionId && allRequiredMapped && columnName.trim();

  const handleTest = async () => {
    if (!canSubmit || rowsToProcess.length === 0) return;

    setIsTesting(true);
    try {
      // Submit a test job with just the first row
      const testRow = rowsToProcess[0];
      
      await submitEnrichmentJob({
        listId,
        rows: [{
          rowId: testRow.id,
          rowIndex: testRow.rowIndex,
          data: testRow.data,
        }],
        prompt: '', // Not used for integrations
        taskType: 'integration',
        columnKey: '_test_',
        integrationConfig: {
          integrationKey: integration.key,
          connectionId: selectedConnectionId,
          inputMappings: Object.fromEntries(
            Object.entries(inputMappings)
              .filter(([, v]) => v != null)
              .map(([k, v]) => [k, v!])
          ),
        },
      });

      toast.success('Test submitted - check results');
      
    } catch (error) {
      console.error('Test error:', error);
      toast.error('Test failed');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;

    // Check credits before submission
    if (requiresCredits('integration')) {
      const rowCount = rowsToProcess.length;
      const creditResult = await checkEnrichmentCredits('integration', rowCount);
      if (!creditResult.canAfford) {
        setCreditCheckResult(creditResult);
        setShowInsufficientCreditsDialog(true);
        return;
      }
      const reservation = await reserveEnrichmentCredits('integration', rowCount, `pending_${Date.now()}`, listId, columnName.trim());
      if (!reservation.success) {
        toast.error(reservation.error || 'Failed to reserve credits');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      // 1. Create the column
      const columnResult = await createIntegrationColumn(
        listId,
        columnName.trim(),
        integration.key,
        selectedConnectionId,
        Object.fromEntries(
          Object.entries(inputMappings)
            .filter(([, v]) => v != null)
            .map(([k, v]) => [k, v!])
        ),
        conditionalEnabled ? conditionalFormula.trim() : undefined,
        conditionalEnabled
      );

      if (!columnResult.success) {
        toast.error(columnResult.error || 'Failed to create column');
        return;
      }

      const newColumnKey = columnResult.column.key;

      // 2. Submit the enrichment job
      const jobResult = await submitEnrichmentJob({
        listId,
        rows: rowsToProcess.map(r => ({
          rowId: r.id,
          rowIndex: r.rowIndex,
          data: r.data,
        })),
        prompt: '', // Not used for integrations
        taskType: 'integration',
        columnKey: newColumnKey,
        integrationConfig: {
          integrationKey: integration.key,
          connectionId: selectedConnectionId,
          inputMappings: Object.fromEntries(
            Object.entries(inputMappings)
              .filter(([, v]) => v != null)
              .map(([k, v]) => [k, v!])
          ),
        },
      });

      // 3. Dispatch event for WebSocket connection
      const websocketUrl = getWebSocketUrl(jobResult.jobId);
      window.dispatchEvent(
        new CustomEvent('enrichment:jobSubmitted', {
          detail: {
            jobId: jobResult.jobId,
            websocketUrl,
            listId,
            columnKey: newColumnKey,
            rowCount: rowsToProcess.length,
          },
        })
      );

      toast.success(`Running ${integration.name} on ${rowsToProcess.length} rows`);
      onOpenChange(false);
      onComplete?.();
      
    } catch (error) {
      console.error('Submit error:', error);
      toast.error('Failed to run integration');
    } finally {
      setIsSubmitting(false);
    }
  };

  const providerUrl = provider?.website || `https://${integration.providerKey}.com`;
  const faviconUrl = `https://www.google.com/s2/favicons?domain=${providerUrl}&sz=32`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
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
                    parent.innerHTML = `<svg class="w-5 h-5 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`;
                  }
                }}
              />
            </div>
            <span className="truncate">{integration.name}</span>
            <span className="text-sm text-muted-foreground font-normal">by {provider?.name}</span>
          </DialogTitle>
          <DialogDescription>{integration.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Column Name */}
          <div className="space-y-2">
            <Label htmlFor="column-name">Column Name</Label>
            <Input
              id="column-name"
              value={columnName}
              onChange={e => setColumnName(e.target.value)}
              placeholder="Enter column name..."
            />
          </div>

          <Separator />

          {/* Connection Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>{provider?.name} Connection</Label>
              {!isOAuthProvider && !showInlineCreate && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowInlineCreate(true)}
                  className="h-7 text-xs"
                >
                  <Plus className="h-3 w-3 mr-1" />
                  New Connection
                </Button>
              )}
            </div>

            {loadingConnections ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading connections...
              </div>
            ) : isOAuthProvider ? (
              // OAuth provider UI
              connections.length === 0 ? (
                <div className="space-y-3">
                  <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>
                      Connect your {provider?.name} account to continue.
                    </AlertDescription>
                  </Alert>
                  <div className="flex gap-2">
                    {integration.providerKey === 'slack' && (
                      <SlackOAuthButton
                        onSuccess={(connectionId, workspace) => {
                          toast.success(`Connected to ${workspace}`);
                          loadConnections();
                        }}
                        onError={(error) => toast.error(error)}
                        buttonText="Connect Slack"
                      />
                    )}
                    {integration.providerKey === 'hubspot' && (
                      <HubSpotOAuthButton
                        onSuccess={(connectionId, portal) => {
                          toast.success(`Connected to ${portal}`);
                          loadConnections();
                        }}
                        onError={(error) => toast.error(error)}
                        buttonText="Connect HubSpot"
                      />
                    )}
                    {(integration.providerKey === 'google_sheets' || integration.providerKey === 'gmail') && (
                      <Button
                        variant="outline"
                        onClick={async () => {
                          try {
                            const res = await fetch('/api/integrations/google/auth');
                            const data = await res.json();
                            if (data.url) {
                              const popup = window.open(data.url, 'google-oauth', 'width=600,height=700');
                              const handleMessage = (event: MessageEvent) => {
                                if (event.data?.type === 'GOOGLE_OAUTH_SUCCESS') {
                                  window.removeEventListener('message', handleMessage);
                                  toast.success('Google account connected');
                                  loadConnections();
                                } else if (event.data?.type === 'GOOGLE_OAUTH_ERROR') {
                                  window.removeEventListener('message', handleMessage);
                                  toast.error(event.data.error || 'Connection failed');
                                }
                              };
                              window.addEventListener('message', handleMessage);
                            }
                          } catch {
                            toast.error('Failed to start Google auth');
                          }
                        }}
                      >
                        <img src="https://www.google.com/s2/favicons?domain=google.com&sz=16" alt="" className="w-4 h-4 mr-2" />
                        Connect Google
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Select
                    value={selectedConnectionId}
                    onValueChange={setSelectedConnectionId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select a connection..." />
                    </SelectTrigger>
                    <SelectContent>
                      {connections.map(conn => (
                        <SelectItem key={conn.id} value={conn.id}>
                          {conn.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex gap-2">
                    {integration.providerKey === 'slack' && (
                      <SlackOAuthButton
                        onSuccess={(connectionId, workspace) => {
                          toast.success(`Connected to ${workspace}`);
                          loadConnections();
                        }}
                        onError={(error) => toast.error(error)}
                        buttonText="Add Another"
                        variant="ghost"
                        size="sm"
                      />
                    )}
                    {integration.providerKey === 'hubspot' && (
                      <HubSpotOAuthButton
                        onSuccess={(connectionId, portal) => {
                          toast.success(`Connected to ${portal}`);
                          loadConnections();
                        }}
                        onError={(error) => toast.error(error)}
                        buttonText="Add Another"
                        variant="ghost"
                        size="sm"
                      />
                    )}
                  </div>
                </div>
              )
            ) : showInlineCreate ? (
              <div className="space-y-3 p-3 border rounded-lg bg-muted/30">
                <div className="space-y-2">
                  <Label htmlFor="connection-name" className="text-xs">
                    Connection Name
                  </Label>
                  <Input
                    id="connection-name"
                    value={inlineConnectionName}
                    onChange={e => setInlineConnectionName(e.target.value)}
                    placeholder={`My ${provider?.name} API`}
                    className="h-8"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="api-key" className="text-xs">
                    {provider?.authLabel || 'API Key'}
                  </Label>
                  <Input
                    id="api-key"
                    type="password"
                    value={inlineApiKey}
                    onChange={e => setInlineApiKey(e.target.value)}
                    placeholder="Enter your API key..."
                    className="h-8"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={handleCreateInlineConnection}
                    disabled={creatingConnection}
                    className="h-7"
                  >
                    {creatingConnection ? (
                      <Loader2 className="h-3 w-3 animate-spin mr-1" />
                    ) : (
                      <Check className="h-3 w-3 mr-1" />
                    )}
                    Save
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setShowInlineCreate(false);
                      setInlineConnectionName('');
                      setInlineApiKey('');
                    }}
                    className="h-7"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : connections.length === 0 ? (
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  No {provider?.name} connections found. Create one to continue.
                </AlertDescription>
              </Alert>
            ) : (
              <Select
                value={selectedConnectionId}
                onValueChange={setSelectedConnectionId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a connection..." />
                </SelectTrigger>
                <SelectContent>
                  {connections.map(conn => (
                    <SelectItem key={conn.id} value={conn.id}>
                      {conn.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <Separator />

          {/* Input Mappings */}
          <div className="space-y-4">
            <Label>Setup Inputs</Label>
            <div className="space-y-3">
              {integration.inputs.map(input => (
                <div key={input.key} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`input-${input.key}`} className="text-sm font-normal">
                      {input.label}
                    </Label>
                    {input.required ? (
                      <Badge variant="destructive" className="text-[10px] px-1 py-0">
                        Required
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px] px-1 py-0">
                        Optional
                      </Badge>
                    )}
                  </div>
                  {input.description && (
                    <p className="text-xs text-muted-foreground">{input.description}</p>
                  )}
                  <ColumnMappingSelect
                    value={inputMappings[input.key] || null}
                    onChange={mapping => handleInputMappingChange(input.key, mapping)}
                    columns={columns}
                    sampleRows={sampleRows}
                    placeholder={input.placeholder || `Select column for ${input.label.toLowerCase()}...`}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Conditional Runs Section */}
          <Collapsible open={showConditional} onOpenChange={setShowConditional}>
            <CollapsibleTrigger asChild>
              <div className="flex items-center space-x-2 cursor-pointer hover:bg-muted/50 p-2 rounded-md -mx-2">
                <Checkbox
                  id="conditional-enabled"
                  checked={conditionalEnabled}
                  onCheckedChange={(checked) => {
                    setConditionalEnabled(!!checked);
                    if (checked) setShowConditional(true);
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
                <Label
                  htmlFor="conditional-enabled"
                  className="flex-1 cursor-pointer flex items-center gap-2 text-sm"
                >
                  <Filter className="h-4 w-4" />
                  Only run if
                  {conditionalEnabled && filteredRowsForConditional.length !== rows.length && (
                    <span className="text-xs text-muted-foreground">
                      ({filteredRowsForConditional.length}/{rows.length})
                    </span>
                  )}
                </Label>
              </div>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-4">
              <ConditionalFormulaBuilder
                formula={conditionalFormula}
                onFormulaChange={setConditionalFormula}
                availableColumns={availableColumns}
                previewRows={previewRows}
              />
            </CollapsibleContent>
          </Collapsible>

          {/* Row count info */}
          <div className="text-sm text-muted-foreground">
            {selectedRowIds && selectedRowIds.length > 0 ? (
              <span>Will run on {rowsToProcess.length} selected rows</span>
            ) : (
              <span>Will run on all {rowsToProcess.length} rows</span>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={handleTest}
            disabled={!canSubmit || isTesting || isSubmitting || rowsToProcess.length === 0}
          >
            {isTesting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <Play className="h-4 w-4 mr-2" />
            )}
            Test (1 row)
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit || isSubmitting || isTesting}
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <PlayCircle className="h-4 w-4 mr-2" />
            )}
            Run on {rowsToProcess.length} rows
          </Button>
        </DialogFooter>

        {/* Insufficient Credits Dialog */}
        {creditCheckResult && (
          <InsufficientCreditsDialog
            open={showInsufficientCreditsDialog}
            onOpenChange={setShowInsufficientCreditsDialog}
            availableCredits={creditCheckResult.available}
            requiredCredits={creditCheckResult.required}
            totalRows={creditCheckResult.totalRows}
            affordableRows={creditCheckResult.affordableRows}
            costPerTask={creditCheckResult.costPerTask}
            onRunPartial={async (rowCount) => {
              setShowInsufficientCreditsDialog(false);
              const reservation = await reserveEnrichmentCredits('integration', rowCount, `partial_${Date.now()}`, listId, columnName.trim());
              if (reservation.success) {
                handleSubmit();
              } else {
                toast.error(reservation.error || 'Failed to reserve credits');
              }
            }}
            isLoading={isSubmitting}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
