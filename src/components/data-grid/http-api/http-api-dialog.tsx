'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TemplateInput } from './template-input';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Loader2, Plus, Trash2, Globe, AlertCircle, TestTube2, Filter } from 'lucide-react';
import { createHttpApiColumn, type HttpApiConfig } from '@/lib/data-grid/http-api-actions';
import { submitEnrichmentJob } from '@/lib/aws-enrichment-client';
import { InsufficientCreditsDialog } from '../insufficient-credits-dialog';
import { checkEnrichmentCredits, reserveEnrichmentCredits, type CreditCheckResult } from '@/lib/credits/enrichment-credits';
import { requiresCredits } from '@/lib/credits/credit-costs';
import { validateEndpointHost, type HostValidationResult } from '@/lib/http-api/host-validation-actions';
import { HostReviewRequestDialog } from './host-review-request-dialog';
import { detectSecretsInRequest } from '@/lib/http-api/secret-detection';
import { SecretWarningDialog } from './secret-warning-dialog';
import { ConditionalFormulaBuilder } from '../conditional/conditional-formula-builder';
import { evaluateConditionOnRows, validateConditionalFormula } from '@/lib/conditional/evaluate-condition';
import type { ListColumn } from '@/db/schema';

import {
  createHttpApiConnection,
  listHttpApiConnections,
  type HttpApiConnectionPublic,
  type HttpApiConnectionAuthType,
} from '@/lib/connections/http-api-connection-actions';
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

type HttpApiDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  columns: Array<{ key: string; name: string }>;
  availableColumns: ListColumn[];
  rows: Array<{ id: string; rowIndex: number; data: Record<string, unknown> }>;
  selectedRowIds?: string[];
};

type ColumnOption = { key: string; label: string };

type KeyValuePair = { key: string; value: string };

const NO_CONNECTION_VALUE = '__no_connection__';

type TestOutcome =
  | { ok: true; value: unknown }
  | { ok: false; error: string };

function formatTestValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '';

    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return JSON.stringify(parsed, null, 2);
    } catch {
      return value;
    }
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

async function waitForTestOutcome(params: {
  websocketUrl: string;
  rowId: string;
  timeoutMs?: number;
}): Promise<TestOutcome> {
  const { websocketUrl, rowId, timeoutMs = 45_000 } = params;

  return new Promise<TestOutcome>(resolve => {
    let settled = false;
    const settle = (outcome: TestOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    const ws = new WebSocket(websocketUrl);
    const timeout = window.setTimeout(() => {
      try {
        ws.close(1000, 'Timeout');
      } catch {
        // ignore
      }
      settle({ ok: false, error: 'Test timed out. Please try again.' });
    }, timeoutMs);

    ws.onclose = closeEvent => {
      if (settled) return;
      window.clearTimeout(timeout);

      // 1000 = normal closure, 1001 = going away
      if (closeEvent.code === 1000 || closeEvent.code === 1001) {
        return;
      }

      settle({ ok: false, error: 'Unable to connect to live test updates. Please try again.' });
    };

    ws.onmessage = event => {
      try {
        const parsed = JSON.parse(event.data) as unknown;
        if (!parsed || typeof parsed !== 'object') {
          return;
        }

        const message = parsed as Record<string, unknown>;
        const type = message.type;

        // For single-row test jobs, a task_failed message might not include rowId.
        if (type === 'task_failed') {
          window.clearTimeout(timeout);
          try {
            ws.close(1000, 'Done');
          } catch {
            // ignore
          }

          const error = typeof message.error === 'string' && message.error.trim()
            ? message.error
            : 'Test failed.';

          settle({ ok: false, error });
          return;
        }

        if (type === 'task_completed') {
          const messageRowId = typeof message.rowId === 'string' ? message.rowId : null;
          if (messageRowId !== rowId) {
            return;
          }

          window.clearTimeout(timeout);
          try {
            ws.close(1000, 'Done');
          } catch {
            // ignore
          }

          const result = message.result;
          const value = typeof result === 'object' && result && 'value' in result
            ? (result as { value?: unknown }).value
            : undefined;

          settle({ ok: true, value });
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onerror = () => {
      window.clearTimeout(timeout);
      try {
        ws.close(1000, 'Error');
      } catch {
        // ignore
      }
      settle({ ok: false, error: 'Unable to connect to live test updates. Please try again.' });
    };
  });
}

function buildAuthenticatedWebSocketUrl(websocketBaseUrl: string, jobId: string): string {
  if (typeof window === 'undefined') {
    return websocketBaseUrl;
  }

  const token = localStorage.getItem('bearer_token');
  if (!token) {
    return websocketBaseUrl;
  }

  const url = new URL(websocketBaseUrl);
  url.searchParams.set('token', token);
  url.searchParams.set('jobId', jobId);
  return url.toString();
}

export function HttpApiDialog({
  open,
  onOpenChange,
  listId,
  columns,
  availableColumns,
  rows,
  selectedRowIds,
}: HttpApiDialogProps) {
  // Column configuration
  const [columnName, setColumnName] = useState('');
  const [connections, setConnections] = useState<HttpApiConnectionPublic[]>([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>('');
  const [loadingConnections, setLoadingConnections] = useState(false);
  const [createConnOpen, setCreateConnOpen] = useState(false);

  // Inline create connection state
  const [newConnName, setNewConnName] = useState('');
  const [newConnAllowedHostsText, setNewConnAllowedHostsText] = useState('');
  const [newConnAuthType, setNewConnAuthType] = useState<HttpApiConnectionAuthType>('bearer');
  const [newConnAuthHeaderName, setNewConnAuthHeaderName] = useState('X-API-Key');
  const [newConnAuthQueryParamName, setNewConnAuthQueryParamName] = useState('api_key');
  const [newConnSecret, setNewConnSecret] = useState('');
  const [creatingConn, setCreatingConn] = useState(false);

  // HTTP configuration
  const [method, setMethod] = useState<'GET' | 'POST' | 'PUT' | 'DELETE'>('GET');
  const [urlTemplate, setUrlTemplate] = useState('');
  const [headers, setHeaders] = useState<KeyValuePair[]>([]);
  const [queryParams, setQueryParams] = useState<KeyValuePair[]>([]);
  const [bodyTemplate, setBodyTemplate] = useState('');
  const [removeEmptyFields, setRemoveEmptyFields] = useState(false);

  // Response configuration
  const [responseMode, setResponseMode] = useState<'raw_json' | 'json_path' | 'raw_text' | 'status_code'>('raw_json');
  const [jsonPath, setJsonPath] = useState('');

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  // Host validation state
  const [hostReviewDialogOpen, setHostReviewDialogOpen] = useState(false);
  const [blockedHost, setBlockedHost] = useState('');
  const [blockedEndpoint, setBlockedEndpoint] = useState('');

  // Secret detection state
  const [secretWarningOpen, setSecretWarningOpen] = useState(false);
  const [secretDetectionReason, setSecretDetectionReason] = useState('');
  const [secretFieldName, setSecretFieldName] = useState('');
  const [secretLocation, setSecretLocation] = useState<'header' | 'query'>('header');
  const [pendingAction, setPendingAction] = useState<'test' | 'submit' | null>(null);

  // Credit check state
  const [showInsufficientCreditsDialog, setShowInsufficientCreditsDialog] = useState(false);
  const [creditCheckResult, setCreditCheckResult] = useState<CreditCheckResult | null>(null);

  // Conditional runs state
  const [conditionalEnabled, setConditionalEnabled] = useState(false);
  const [conditionalFormula, setConditionalFormula] = useState('');
  const [showConditional, setShowConditional] = useState(false);

  const selectedConnection = useMemo(() => {
    if (!selectedConnectionId) return null;
    return connections.find(c => c.id === selectedConnectionId) || null;
  }, [connections, selectedConnectionId]);

  const connectionSelectValue = selectedConnectionId || NO_CONNECTION_VALUE;

  const parseAllowedHosts = useCallback((raw: string) => {
    return raw
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);
  }, []);

  const loadConnections = useCallback(async () => {
    setLoadingConnections(true);
    try {
      const res = await listHttpApiConnections();
      if (res.success) {
        setConnections(res.connections);
      } else {
        setConnections([]);
      }
    } finally {
      setLoadingConnections(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadConnections();
    }
  }, [open, loadConnections]);

  // Extract referenced columns from URL, headers, query, and body templates
  const referencedColumns = useMemo(() => {
    const refs = new Set<string>();
    const templatePattern = /\{\{([^}]+)\}\}/g;

    // Check URL template
    let match;
    while ((match = templatePattern.exec(urlTemplate)) !== null) {
      refs.add(match[1].trim());
    }

    // Check headers
    for (const { value } of headers) {
      templatePattern.lastIndex = 0;
      while ((match = templatePattern.exec(value)) !== null) {
        refs.add(match[1].trim());
      }
    }

    // Check query params
    for (const { value } of queryParams) {
      templatePattern.lastIndex = 0;
      while ((match = templatePattern.exec(value)) !== null) {
        refs.add(match[1].trim());
      }
    }

    // Check body template
    if (bodyTemplate) {
      templatePattern.lastIndex = 0;
      while ((match = templatePattern.exec(bodyTemplate)) !== null) {
        refs.add(match[1].trim());
      }
    }

    return Array.from(refs);
  }, [urlTemplate, headers, queryParams, bodyTemplate]);

  const getBaseRefName = useCallback((refName: string) => {
    return refName.split('.')[0]?.trim() ?? '';
  }, []);

  // Build source columns mapping
  const sourceColumns = useMemo(() => {
    const mapping: Record<string, string> = {};
    for (const ref of referencedColumns) {
      const baseRef = getBaseRefName(ref);
      // Find matching column by name or key
      const col = columns.find(
        c => c.name.toLowerCase() === baseRef.toLowerCase() || c.key === baseRef
      );
      if (col) {
        mapping[ref] = col.key;
      }
    }
    return mapping;
  }, [referencedColumns, columns, getBaseRefName]);

  // Check if all referenced columns exist
  const allColumnsValid = useMemo(() => {
    return referencedColumns.every(ref => {
      const baseRef = getBaseRefName(ref);
      return columns.some(
        c => c.name.toLowerCase() === baseRef.toLowerCase() || c.key === baseRef
      );
    });
  }, [referencedColumns, columns, getBaseRefName]);

  // Column options for template autocomplete
  const columnOptions: ColumnOption[] = useMemo(() => {
    return columns.map(col => ({ key: col.key, label: col.name }));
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
      data: row.data,
      rowIndex: row.rowIndex,
    }));
  }, [rows]);

  const templateSampleRows = useMemo(() => {
    return previewRows.map((r) => r.data);
  }, [previewRows]);

  const addHeader = useCallback(() => {
    setHeaders(prev => [...prev, { key: '', value: '' }]);
  }, []);

  const updateHeader = useCallback((index: number, field: 'key' | 'value', value: string) => {
    setHeaders(prev => prev.map((h, i) => i === index ? { ...h, [field]: value } : h));
  }, []);

  const removeHeader = useCallback((index: number) => {
    setHeaders(prev => prev.filter((_, i) => i !== index));
  }, []);

  const addQueryParam = useCallback(() => {
    setQueryParams(prev => [...prev, { key: '', value: '' }]);
  }, []);

  const updateQueryParam = useCallback((index: number, field: 'key' | 'value', value: string) => {
    setQueryParams(prev => prev.map((p, i) => i === index ? { ...p, [field]: value } : p));
  }, []);

  const removeQueryParam = useCallback((index: number) => {
    setQueryParams(prev => prev.filter((_, i) => i !== index));
  }, []);

  const buildHttpApiConfig = useCallback((): HttpApiConfig => {
    const headersObj: Record<string, string> = {};
    for (const { key, value } of headers) {
      if (key.trim()) {
        headersObj[key.trim()] = value;
      }
    }

    const queryObj: Record<string, string> = {};
    for (const { key, value } of queryParams) {
      if (key.trim()) {
        queryObj[key.trim()] = value;
      }
    }

    let parsedBody: unknown = undefined;
    if (bodyTemplate.trim() && method !== 'GET') {
      try {
        parsedBody = JSON.parse(bodyTemplate);
      } catch {
        // If not valid JSON, treat as string template
        parsedBody = bodyTemplate;
      }
    }

    return {
      method,
      urlTemplate,
      headers: Object.keys(headersObj).length > 0 ? headersObj : undefined,
      query: Object.keys(queryObj).length > 0 ? queryObj : undefined,
      bodyTemplate: parsedBody,
      removeEmptyFields,
      response: {
        mode: responseMode,
        path: responseMode === 'json_path' ? jsonPath : undefined,
      },
      timeoutMs: 30000,
    };
  }, [method, urlTemplate, headers, queryParams, bodyTemplate, removeEmptyFields, responseMode, jsonPath]);

  const handleTest = useCallback(async () => {
    if (!urlTemplate.trim()) {
      setError('Please enter an endpoint URL');
      return;
    }

    // Check for hardcoded secrets in headers and query params
    const secretCheck = detectSecretsInRequest(headers, queryParams);
    if (secretCheck.found && !selectedConnectionId) {
      setSecretDetectionReason(secretCheck.reason || 'Potential secret detected');
      setSecretFieldName(secretCheck.fieldName || '');
      setSecretLocation(secretCheck.location || 'header');
      setPendingAction('test');
      setSecretWarningOpen(true);
      return;
    }

    setIsTesting(true);
    setError(null);
    setTestResult(null);

    try {
      // Validate endpoint host before testing
      const connectionAllowedHosts = selectedConnection?.allowedHosts || null;
      const validation = await validateEndpointHost(urlTemplate, connectionAllowedHosts);

      if (!validation.valid) {
        if (validation.reason === 'connection_host_mismatch') {
          setError(
            `The host "${validation.host}" is not allowed by your connection. ` +
            `Allowed hosts: ${validation.connectionAllowedHosts.join(', ')}. ` +
            `Please check your connection settings.`
          );
          setIsTesting(false);
          return;
        }
        if (validation.reason === 'not_in_global_allowlist') {
          setBlockedHost(validation.host);
          setBlockedEndpoint(validation.endpoint);
          setHostReviewDialogOpen(true);
          setIsTesting(false);
          return;
        }
      }

      // Get first row for testing
      const testRow = rows[0];
      if (!testRow) {
        setError('No rows available for testing');
        setIsTesting(false);
        return;
      }

      const httpApiConfig = buildHttpApiConfig();

      // Submit a single-row test job
      const jobResponse = await submitEnrichmentJob({
        listId,
        rows: [{
          rowId: testRow.id,
          rowIndex: testRow.rowIndex,
          data: testRow.data as Record<string, unknown>,
        }],
        prompt: urlTemplate, // Use URL template as prompt for reference
        taskType: 'http_api',
        columnKey: '_test_', // Temporary column key for test
        sourceColumns,
        httpApiConfig,
        connectionId: selectedConnectionId || undefined,
      });

      const websocketUrl = buildAuthenticatedWebSocketUrl(jobResponse.websocketUrl, jobResponse.jobId);

      const outcome = await waitForTestOutcome({
        websocketUrl,
        rowId: testRow.id,
      });

      if (!outcome.ok) {
        setError(outcome.error);
        return;
      }

      const formatted = formatTestValue(outcome.value);
      setTestResult(formatted || '(empty response)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setIsTesting(false);
    }
  }, [urlTemplate, rows, buildHttpApiConfig, listId, sourceColumns, selectedConnectionId, selectedConnection, headers, queryParams]);

  const handleSubmit = useCallback(async () => {
    if (!columnName.trim()) {
      setError('Please enter a column name');
      return;
    }
    if (!urlTemplate.trim()) {
      setError('Please enter an endpoint URL');
      return;
    }
    if (!allColumnsValid) {
      setError('Some referenced columns do not exist');
      return;
    }

    // Check for hardcoded secrets in headers and query params
    const secretCheck = detectSecretsInRequest(headers, queryParams);
    if (secretCheck.found && !selectedConnectionId) {
      setSecretDetectionReason(secretCheck.reason || 'Potential secret detected');
      setSecretFieldName(secretCheck.fieldName || '');
      setSecretLocation(secretCheck.location || 'header');
      setPendingAction('submit');
      setSecretWarningOpen(true);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // Validate endpoint host before creating column
      const connectionAllowedHosts = selectedConnection?.allowedHosts || null;
      const validation = await validateEndpointHost(urlTemplate, connectionAllowedHosts);

      if (!validation.valid) {
        if (validation.reason === 'connection_host_mismatch') {
          setError(
            `The host "${validation.host}" is not allowed by your connection. ` +
            `Allowed hosts: ${validation.connectionAllowedHosts.join(', ')}. ` +
            `Please check your connection settings.`
          );
          setIsSubmitting(false);
          return;
        }
        if (validation.reason === 'not_in_global_allowlist') {
          setBlockedHost(validation.host);
          setBlockedEndpoint(validation.endpoint);
          setHostReviewDialogOpen(true);
          setIsSubmitting(false);
          return;
        }
      }

      // Check credits before submission
      if (requiresCredits('http_api')) {
        const rowCount = filteredRowsForConditional.length;
        const creditResult = await checkEnrichmentCredits('http_api', rowCount);
        if (!creditResult.canAfford) {
          setCreditCheckResult(creditResult);
          setShowInsufficientCreditsDialog(true);
          setIsSubmitting(false);
          return;
        }
        const reservation = await reserveEnrichmentCredits('http_api', rowCount, `pending_${Date.now()}`, listId, columnName.trim());
        if (!reservation.success) {
          setError(reservation.error || 'Failed to reserve credits');
          setIsSubmitting(false);
          return;
        }
      }

      const httpApiConfig = buildHttpApiConfig();

      // 1. Create the column in Postgres
      const columnResult = await createHttpApiColumn(
        listId,
        columnName,
        httpApiConfig,
        referencedColumns,
        selectedConnectionId || undefined,
        conditionalEnabled ? conditionalFormula.trim() : undefined,
        conditionalEnabled
      );

      if (!columnResult.success) {
        throw new Error(columnResult.error);
      }

      const newColumnKey = columnResult.column.key;

      // 2. Determine which rows to process (apply both selection and conditional filtering)
      const baseRows = selectedRowIds && selectedRowIds.length > 0
        ? rows.filter(r => selectedRowIds.includes(r.id))
        : rows;
      
      // Apply conditional filtering
      const rowsToProcess = conditionalEnabled && filteredRowsForConditional.length < baseRows.length
        ? baseRows.filter(r => filteredRowsForConditional.some(fr => fr.id === r.id))
        : baseRows;

      if (rowsToProcess.length === 0) {
        onOpenChange(false);
        return;
      }

      // 3. Submit the enrichment job to AWS
      const jobResponse = await submitEnrichmentJob({
        listId,
        rows: rowsToProcess.map(r => ({
          rowId: r.id,
          rowIndex: r.rowIndex,
          data: r.data as Record<string, unknown>,
        })),
        prompt: urlTemplate,
        taskType: 'http_api',
        columnKey: newColumnKey,
        sourceColumns,
        httpApiConfig,
        connectionId: selectedConnectionId || undefined,
      });

      const websocketUrl = buildAuthenticatedWebSocketUrl(jobResponse.websocketUrl, jobResponse.jobId);

      // 4. Dispatch event for WebSocket streaming
      window.dispatchEvent(new CustomEvent('enrichment:jobSubmitted', {
        detail: {
          jobId: jobResponse.jobId,
          websocketUrl,
          listId,
          columnKey: newColumnKey,
          rowCount: rowsToProcess.length,
        }
      }));

      onOpenChange(false);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create HTTP API column');
    } finally {
      setIsSubmitting(false);
    }
  }, [columnName, urlTemplate, allColumnsValid, buildHttpApiConfig, listId, referencedColumns, selectedRowIds, rows, sourceColumns, selectedConnectionId, selectedConnection, onOpenChange, headers, queryParams, conditionalEnabled, conditionalFormula, filteredRowsForConditional]);

  const resetForm = useCallback(() => {
    setColumnName('');
    setSelectedConnectionId('');
    setMethod('GET');
    setUrlTemplate('');
    setHeaders([]);
    setQueryParams([]);
    setBodyTemplate('');
    setRemoveEmptyFields(false);
    setResponseMode('raw_json');
    setJsonPath('');
    setConditionalEnabled(false);
    setConditionalFormula('');
    setShowConditional(false);
    setError(null);
    setTestResult(null);
  }, []);

  const resetCreateConnectionForm = useCallback(() => {
    setNewConnName('');
    setNewConnAllowedHostsText('');
    setNewConnAuthType('bearer');
    setNewConnAuthHeaderName('X-API-Key');
    setNewConnAuthQueryParamName('api_key');
    setNewConnSecret('');
  }, []);

  const handleCreateConnectionInline = useCallback(async () => {
    if (!newConnName.trim()) {
      setError('Connection name is required');
      return;
    }
    if (newConnAuthType !== 'none' && !newConnSecret.trim()) {
      setError('Secret is required for this auth type');
      return;
    }

    setCreatingConn(true);
    try {
      const res = await createHttpApiConnection({
        name: newConnName.trim(),
        authType: newConnAuthType,
        authHeaderName: newConnAuthType === 'api_key_header' ? newConnAuthHeaderName : null,
        authQueryParamName: newConnAuthType === 'api_key_query' ? newConnAuthQueryParamName : null,
        secret: newConnAuthType === 'none' ? null : newConnSecret,
        allowedHosts: parseAllowedHosts(newConnAllowedHostsText),
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      await loadConnections();
      setSelectedConnectionId(res.connection.id);
      setCreateConnOpen(false);
      resetCreateConnectionForm();
    } finally {
      setCreatingConn(false);
    }
  }, [loadConnections, newConnAllowedHostsText, newConnAuthHeaderName, newConnAuthQueryParamName, newConnAuthType, newConnName, newConnSecret, parseAllowedHosts, resetCreateConnectionForm]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5" />
            HTTP API Enrichment
          </DialogTitle>
          <DialogDescription>
            Call any API endpoint for each row and store the response.
            Use {'{{Column Name}}'} to reference column values.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Column Name */}
          <div className="space-y-2">
            <Label htmlFor="columnName">Column Name</Label>
            <Input
              id="columnName"
              value={columnName}
              onChange={e => setColumnName(e.target.value)}
              placeholder="e.g., API Response"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Connection (Optional)</Label>
              <AlertDialog open={createConnOpen} onOpenChange={setCreateConnOpen}>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    Create
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="max-w-xl">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Create connection</AlertDialogTitle>
                    <AlertDialogDescription>
                      Secrets are encrypted server-side and never sent back to the browser.
                    </AlertDialogDescription>
                  </AlertDialogHeader>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Name</Label>
                      <Input value={newConnName} onChange={e => setNewConnName(e.target.value)} placeholder="e.g. Stripe Prod" />
                    </div>

                    <div className="space-y-2">
                      <Label>Auth type</Label>
                      <Select value={newConnAuthType} onValueChange={v => setNewConnAuthType(v as HttpApiConnectionAuthType)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="bearer">Bearer</SelectItem>
                          <SelectItem value="api_key_header">API Key (Header)</SelectItem>
                          <SelectItem value="api_key_query">API Key (Query)</SelectItem>
                          <SelectItem value="basic">Basic</SelectItem>
                          <SelectItem value="none">None</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {newConnAuthType === 'api_key_header' && (
                      <div className="space-y-2">
                        <Label>Header name</Label>
                        <Input value={newConnAuthHeaderName} onChange={e => setNewConnAuthHeaderName(e.target.value)} />
                      </div>
                    )}

                    {newConnAuthType === 'api_key_query' && (
                      <div className="space-y-2">
                        <Label>Query param name</Label>
                        <Input value={newConnAuthQueryParamName} onChange={e => setNewConnAuthQueryParamName(e.target.value)} />
                      </div>
                    )}

                    {newConnAuthType !== 'none' && (
                      <div className="space-y-2">
                        <Label>Secret</Label>
                        <Input
                          type="password"
                          value={newConnSecret}
                          onChange={e => setNewConnSecret(e.target.value)}
                          placeholder={newConnAuthType === 'basic' ? 'username:password' : 'your-api-key'}
                        />
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label>Allowed hosts (Optional)</Label>
                      <Textarea
                        value={newConnAllowedHostsText}
                        onChange={e => setNewConnAllowedHostsText(e.target.value)}
                        rows={3}
                        placeholder={'api.stripe.com\n*.hubapi.com'}
                      />
                      <div className="text-xs text-muted-foreground">
                        Restrict this connection to specific hosts. Leave empty to allow any host.
                      </div>
                    </div>
                  </div>

                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={creatingConn}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={(e) => {
                        e.preventDefault();
                        void handleCreateConnectionInline();
                      }}
                      disabled={creatingConn}
                    >
                      {creatingConn ? 'Creating…' : 'Create'}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>

            <Select
              value={connectionSelectValue}
              onValueChange={(v) => setSelectedConnectionId(v === NO_CONNECTION_VALUE ? '' : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder={loadingConnections ? 'Loading…' : 'No connection'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CONNECTION_VALUE}>No connection</SelectItem>
                {connections.map(c => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {selectedConnection && (
              <div className="rounded border p-3 text-sm space-y-2">
                <div>
                  <span className="text-muted-foreground">Auth type:</span> <span className="font-mono">{selectedConnection.authType}</span>
                </div>
                <div>
                  <div className="text-muted-foreground">Allowed hosts</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(selectedConnection.allowedHosts || []).slice(0, 6).map(h => (
                      <span key={h} className="rounded bg-muted px-2 py-0.5 text-xs font-mono">
                        {h}
                      </span>
                    ))}
                    {(selectedConnection.allowedHosts || []).length > 6 ? (
                      <span className="rounded bg-muted px-2 py-0.5 text-xs">+{(selectedConnection.allowedHosts || []).length - 6}</span>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* HTTP Method & URL */}
          <div className="space-y-2">
            <Label>Endpoint</Label>
            <div className="flex gap-2">
              <Select value={method} onValueChange={(v) => setMethod(v as typeof method)}>
                <SelectTrigger className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GET">GET</SelectItem>
                  <SelectItem value="POST">POST</SelectItem>
                  <SelectItem value="PUT">PUT</SelectItem>
                  <SelectItem value="DELETE">DELETE</SelectItem>
                </SelectContent>
              </Select>
              <TemplateInput
                value={urlTemplate}
                onChange={setUrlTemplate}
                columns={columnOptions}
                sampleRows={templateSampleRows}
                placeholder="https://api.example.com/users/{{email}}"
                className="flex-1"
              />
            </div>

          </div>

          {/* Headers */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Headers</Label>
              <Button variant="outline" size="sm" onClick={addHeader}>
                <Plus className="h-4 w-4 mr-1" /> Add Header
              </Button>
            </div>
            {headers.map((header, index) => (
              <div key={index} className="flex gap-2">
                <Input
                  value={header.key}
                  onChange={e => updateHeader(index, 'key', e.target.value)}
                  placeholder="Header Name"
                  className="flex-1"
                />
                <TemplateInput
                  value={header.value}
                  onChange={(v) => updateHeader(index, 'value', v)}
                  columns={columnOptions}
                  sampleRows={templateSampleRows}
                  placeholder="Value or type / for columns"
                  className="flex-1"
                />
                <Button variant="ghost" size="icon" onClick={() => removeHeader(index)}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>

          {/* Query Parameters */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Query Parameters</Label>
              <Button variant="outline" size="sm" onClick={addQueryParam}>
                <Plus className="h-4 w-4 mr-1" /> Add Param
              </Button>
            </div>
            {queryParams.map((param, index) => (
              <div key={index} className="flex gap-2">
                <Input
                  value={param.key}
                  onChange={e => updateQueryParam(index, 'key', e.target.value)}
                  placeholder="Param Name"
                  className="flex-1"
                />
                <TemplateInput
                  value={param.value}
                  onChange={(v) => updateQueryParam(index, 'value', v)}
                  columns={columnOptions}
                  sampleRows={templateSampleRows}
                  placeholder="Value or type / for columns"
                  className="flex-1"
                />
                <Button variant="ghost" size="icon" onClick={() => removeQueryParam(index)}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>

          {/* Request Body (for POST/PUT) */}
          {(method === 'POST' || method === 'PUT') && (
            <div className="space-y-2">
              <Label>Request Body (JSON)</Label>
              <TemplateInput
                value={bodyTemplate}
                onChange={setBodyTemplate}
                columns={columnOptions}
                sampleRows={templateSampleRows}
                placeholder={'{\n  "email": "{{email}}",\n  "name": "{{name}}"\n}\nType / to reference columns'}
                multiline
                rows={6}
                className="font-mono text-sm"
              />

              <div className="flex items-center gap-2">
                <Switch
                  checked={removeEmptyFields}
                  onCheckedChange={setRemoveEmptyFields}
                />
                <Label className="text-sm text-muted-foreground">
                  Remove empty fields from request
                </Label>
              </div>
            </div>
          )}

          {/* Response Extraction */}
          <div className="space-y-2">
            <Label>Response Extraction</Label>
            <Select value={responseMode} onValueChange={(v) => setResponseMode(v as typeof responseMode)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="raw_json">Full JSON Response</SelectItem>
                <SelectItem value="json_path">Extract Field (JSON Path)</SelectItem>
                <SelectItem value="raw_text">Raw Text</SelectItem>
                <SelectItem value="status_code">Status Code Only</SelectItem>
              </SelectContent>
            </Select>
            {responseMode === 'json_path' && (
              <Input
                value={jsonPath}
                onChange={e => setJsonPath(e.target.value)}
                placeholder="e.g., data.user.email"
              />
            )}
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

          {/* Referenced Columns Info */}
          {referencedColumns.length > 0 && (
            <div className="text-sm">
              <Label className="text-muted-foreground">Referenced columns:</Label>
              <div className="flex flex-wrap gap-1 mt-1">
                {referencedColumns.map(ref => {
                  const baseRef = getBaseRefName(ref);
                  const isValid = columns.some(
                    c => c.name.toLowerCase() === baseRef.toLowerCase() || c.key === baseRef
                  );
                  return (
                    <span
                      key={ref}
                      className={`px-2 py-0.5 rounded text-xs ${
                        isValid ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' : 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                      }`}
                    >
                      {ref}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Error Display */}
          {error && (
            <div className="flex items-center gap-2 text-destructive text-sm">
              <AlertCircle className="h-4 w-4" />
              {error}
            </div>
          )}

          {/* Test Result */}
          {testResult && (
            <div className="p-3 bg-muted rounded text-sm font-mono whitespace-pre-wrap">
              {testResult}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleTest} disabled={isTesting || !urlTemplate.trim()}>
            {isTesting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <TestTube2 className="h-4 w-4 mr-2" />}
            Test (1 row)
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting || !columnName.trim() || !urlTemplate.trim()}>
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Run on {selectedRowIds && selectedRowIds.length > 0 ? `${selectedRowIds.length} selected` : 'all'} rows
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* Host Review Request Dialog */}
      <HostReviewRequestDialog
        open={hostReviewDialogOpen}
        onOpenChange={setHostReviewDialogOpen}
        host={blockedHost}
        endpoint={blockedEndpoint}
      />

      {/* Secret Warning Dialog */}
      <SecretWarningDialog
        open={secretWarningOpen}
        onOpenChange={setSecretWarningOpen}
        onCreateConnection={() => {
          setSecretWarningOpen(false);
          setCreateConnOpen(true);
        }}
        detectionReason={secretDetectionReason}
        fieldName={secretFieldName}
        location={secretLocation}
      />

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
            const reservation = await reserveEnrichmentCredits('http_api', rowCount, `partial_${Date.now()}`, listId, columnName.trim());
            if (reservation.success) {
              handleSubmit();
            } else {
              setError(reservation.error || 'Failed to reserve credits');
            }
          }}
          isLoading={isSubmitting}
        />
      )}
    </Dialog>
  );
}