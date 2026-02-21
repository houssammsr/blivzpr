'use client';

import * as React from 'react';
import Papa from 'papaparse';
import { Upload, Loader2, AlertCircle, CheckCircle, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';

import {
  deduplicateHeaders,
  stripBom,
  inferColumnTypes,
  generateColumnDefinitions,
  type ColumnType,
} from '@/lib/csv/infer-column-types';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

// Type definitions

interface ColumnDefinition {
  name: string;
  key: string;
  type: ColumnType;
  order: number;
}

interface CsvPreview {
  headers: string[];
  columns: ColumnDefinition[];
  totalRows: number; // data rows count considering header toggle
}

interface UploadCsvDialogProps {
  children?: React.ReactNode;
  onSuccess?: (listId: string) => void;
}

type Step = 'upload' | 'preview' | 'uploading' | 'processing' | 'redirecting';

export function UploadCsvDialog({ children, onSuccess }: UploadCsvDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<Step>('upload');
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<CsvPreview | null>(null);
  const [listName, setListName] = React.useState('');
  const [firstRowIsHeader, setFirstRowIsHeader] = React.useState(true);
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [processedRows, setProcessedRows] = React.useState<number>(0);
  const [scanInfo, setScanInfo] = React.useState<{
    totalNonEmptyRows: number;
    firstRowValues: string[];
    columnCount: number;
  } | null>(null);

  // Recompute preview when header toggle changes after scan
  React.useEffect(() => {
    if (!scanInfo) return;

    const headersWhenHeader = deduplicateHeaders(scanInfo.firstRowValues);
    const generatedHeaders = Array.from(
      { length: scanInfo.columnCount },
      (_, i) => `Column ${i + 1}`,
    );
    const finalHeaders = firstRowIsHeader ? headersWhenHeader : generatedHeaders;

    const defaultTypes = Object.fromEntries(
      finalHeaders.map(h => [h, 'string' as ColumnType]),
    ) as Record<string, ColumnType>;
    const columns: ColumnDefinition[] = generateColumnDefinitions(finalHeaders, defaultTypes);

    const dataRowCount = firstRowIsHeader
      ? Math.max(0, scanInfo.totalNonEmptyRows - 1)
      : scanInfo.totalNonEmptyRows;

    setPreview({ headers: finalHeaders, columns, totalRows: dataRowCount });
  }, [firstRowIsHeader, scanInfo]);

  // Reset state when dialog closes
  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setStep('upload');
      setFile(null);
      setPreview(null);
      setListName('');
      setFirstRowIsHeader(true);
      setJobId(null);
      setError(null);
      setIsProcessing(false);
      setProcessedRows(0);
      setScanInfo(null);
    }
    setOpen(newOpen);
  };

  // Lightweight scan to get column count, first row values, and total non-empty rows
  const scanCsvFile = React.useCallback((csvFile: File) => {
    return new Promise<{
      totalNonEmptyRows: number;
      firstRowValues: string[];
      columnCount: number;
    }>((resolve, reject) => {
      let totalNonEmptyRows = 0;
      let firstRowValues: string[] | null = null;

      Papa.parse<string[]>(csvFile, {
        header: false,
        skipEmptyLines: true,
        worker: false,
        fastMode: true,
        step: (results, parser) => {
          const row = results.data as unknown as string[];
          if (!row || row.length === 0) return;
          totalNonEmptyRows++;
          if (!firstRowValues) {
            // Strip BOM on first cell, trim all values
            firstRowValues = row.map((val, idx) => {
              const v = typeof val === 'string' ? val.trim() : (val as unknown as string);
              return idx === 0 ? stripBom(v) : v;
            });
          }
        },
        complete: () => {
          if (!firstRowValues) {
            reject(new Error('CSV file appears to be empty'));
            return;
          }
          resolve({
            totalNonEmptyRows,
            firstRowValues,
            columnCount: firstRowValues.length,
          });
        },
        error: err => reject(err),
      });
    });
  }, []);

  // Handle file selection
  const handleFileSelect = React.useCallback(
    async (selectedFile: File) => {
      try {
        setError(null);
        setFile(selectedFile);

        // Generate default list name from filename
        const defaultName = selectedFile.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
        setListName(defaultName);

        // Lightweight scan
        const scanned = await scanCsvFile(selectedFile);
        setScanInfo(scanned);

        // Build headers based on current toggle
        const headersWhenHeader = deduplicateHeaders(scanned.firstRowValues);
        const generatedHeaders = Array.from(
          { length: scanned.columnCount },
          (_, i) => `Column ${i + 1}`,
        );
        const finalHeaders = firstRowIsHeader ? headersWhenHeader : generatedHeaders;

        // Build a small sample to infer types using Papa with header=true to obtain key-value rows
        const sampleRows: Record<string, string>[] = await new Promise((resolve, reject) => {
          const rows: Record<string, string>[] = [];

          if (firstRowIsHeader) {
            // Parse with headers from file and take first N objects
            Papa.parse<Record<string, string>>(selectedFile, {
              header: true,
              skipEmptyLines: true,
              worker: false,
              transformHeader: h => stripBom((h ?? '').trim()),
              transform: v => (typeof v === 'string' ? v.trim() : (v as unknown as string)),
              step: (results, parser) => {
                if (rows.length >= 50) {
                  parser.abort();
                  return;
                }
                rows.push(results.data as Record<string, string>);
              },
              complete: () => resolve(rows),
              error: err => reject(err),
            });
          } else {
            // Parse as arrays, then map to generated headers
            const arrayRows: string[][] = [];
            Papa.parse<string[]>(selectedFile, {
              header: false,
              skipEmptyLines: true,
              worker: false,
              fastMode: true,
              step: (results, parser) => {
                if (arrayRows.length >= 50) {
                  parser.abort();
                  return;
                }
                const arr = (results.data as unknown as string[]).map(v =>
                  typeof v === 'string' ? v.trim() : (v as unknown as string),
                );
                arrayRows.push(arr);
              },
              complete: () => {
                const mapped = arrayRows.map(arr => {
                  const obj: Record<string, string> = {};
                  finalHeaders.forEach((h, i) => {
                    obj[h] = (arr[i] ?? '').toString();
                  });
                  return obj;
                });
                resolve(mapped);
              },
              error: err => reject(err),
            });
          }
        });

        // Infer types from the sample and generate column definitions with unique keys
        const types = inferColumnTypes(sampleRows);
        const columns: ColumnDefinition[] = generateColumnDefinitions(finalHeaders, types);

        const dataRowCount = firstRowIsHeader
          ? Math.max(0, scanned.totalNonEmptyRows - 1)
          : scanned.totalNonEmptyRows;

        setPreview({ headers: finalHeaders, columns, totalRows: dataRowCount });

        setStep('preview');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to parse CSV file';
        setError(message);
        toast.error(message);
      }
    },
    [scanCsvFile, firstRowIsHeader],
  );

  // Handle drag and drop
  const handleDrop = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const files = Array.from(e.dataTransfer.files);
      const csvFile = files.find(f => f.type === 'text/csv' || f.name.endsWith('.csv'));

      if (csvFile) {
        handleFileSelect(csvFile);
      } else {
        toast.error('Please select a CSV file');
      }
    },
    [handleFileSelect],
  );

  // Handle file input change
  const handleFileInputChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selectedFile = e.target.files?.[0];
      if (selectedFile) {
        handleFileSelect(selectedFile);
      }
    },
    [handleFileSelect],
  );

  // Process CSV upload and create job
  const handleUpload = React.useCallback(async () => {
    if (!file || !preview || !listName.trim()) {
      toast.error('Please fill in all required fields');
      return;
    }

    try {
      setStep('uploading');
      setError(null);

      // Generate job ID for tracking
      const newJobId = crypto.randomUUID();
      setJobId(newJobId);

      // Get presigned URL for R2 upload
      const presignResponse = await fetch('/api/uploads/r2-presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          contentType: 'text/csv',
          size: file.size,
        }),
      });

      if (!presignResponse.ok) {
        throw new Error('Failed to get upload URL');
      }

      const { uploadUrl, key, bucket } = await presignResponse.json();

      // Upload file directly to R2
      const uploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': 'text/csv',
        },
      });

      if (!uploadResponse.ok) {
        throw new Error('Failed to upload file');
      }

      // Enqueue processing job
      const enqueueResponse = await fetch('/api/lists/enqueue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: newJobId,
          listName: listName.trim(),
          firstRowIsHeader,
          columns: preview.columns,
          totalRows: preview.totalRows,
          r2: {
            bucket,
            key,
            contentType: 'text/csv',
            size: file.size,
          },
        }),
      });

      if (!enqueueResponse.ok) {
        throw new Error('Failed to start processing');
      }

      setStep('processing');
      setIsProcessing(true);

      // Start polling for job status
      pollJobStatus(newJobId, preview.totalRows);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      setError(message);
      toast.error(message);
      setStep('preview');
    }
  }, [file, preview, listName, firstRowIsHeader]);

  // Poll job status
  const pollJobStatus = React.useCallback(
    async (jobIdToPoll: string, expectedRows?: number) => {
      // Scale timeout based on expected row count:
      // Small files: 60 attempts (5 min). Large files: up to 360 attempts (30 min).
      const baseAttempts = 60;
      const extraAttempts = expectedRows ? Math.ceil(expectedRows / 5000) * 12 : 0;
      const maxAttempts = Math.min(baseAttempts + extraAttempts, 360);
      let attempts = 0;

      const poll = async () => {
        try {
          const response = await fetch(`/api/lists/jobs/${jobIdToPoll}`);
          if (!response.ok) {
            throw new Error('Failed to check job status');
          }

          const jobStatus = await response.json();

          if (typeof jobStatus.processedRows === 'number') {
            setProcessedRows(jobStatus.processedRows);
          }

          switch (jobStatus.state) {
            case 'succeeded':
              setIsProcessing(false);
              toast.success('CSV imported successfully!');
              setStep('redirecting');
              if (jobStatus.listId && onSuccess) {
                onSuccess(jobStatus.listId);
              }
              return;

            case 'failed':
              setIsProcessing(false);
              setError(jobStatus.error || 'Import failed');
              toast.error(jobStatus.error || 'Import failed');
              setStep('preview');
              return;

            case 'running':
            case 'queued':
              attempts++;
              if (attempts < maxAttempts) {
                setTimeout(poll, 5000);
              } else {
                throw new Error('Import timed out');
              }
              break;
          }
        } catch (err) {
          setIsProcessing(false);
          const message = err instanceof Error ? err.message : 'Failed to check import status';
          setError(message);
          toast.error(message);
          setStep('preview');
        }
      };

      poll();
    },
    [onSuccess],
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {children || (
          <Button>
            <Upload className="mr-2 h-4 w-4" />
            Import CSV
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] max-w-4xl overflow-hidden">
        {step === 'upload' && (
          <>
            <DialogHeader>
              <DialogTitle>Upload CSV File</DialogTitle>
              <DialogDescription>
                Upload a CSV file to create a new list. We&apos;ll automatically detect column types
                and structure.
              </DialogDescription>
            </DialogHeader>

            <div
              className="border-border hover:border-muted-foreground/50 cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors"
              onDrop={handleDrop}
              onDragOver={e => e.preventDefault()}
              onClick={() => document.getElementById('file-input')?.click()}
            >
              <Upload className="text-muted-foreground/60 mx-auto h-12 w-12" />
              <div className="mt-4">
                <p className="text-lg font-medium">Drop your CSV file here</p>
                <p className="text-muted-foreground mt-1 text-sm">or click to browse</p>
              </div>
              <input
                id="file-input"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileInputChange}
                className="hidden"
              />
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </>
        )}

        {step === 'preview' && preview && (
          <>
            <DialogHeader>
              <DialogTitle>Preview & Configure</DialogTitle>
              <DialogDescription>
                Review your data and configure the import settings.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 overflow-y-auto">
              {/* Configuration */}
              <Card className="p-4">
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="list-name">List Name</Label>
                    <Input
                      id="list-name"
                      value={listName}
                      onChange={e => setListName(e.target.value)}
                      placeholder="Enter a name for this list"
                    />
                  </div>

                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="first-row-header"
                      checked={firstRowIsHeader}
                      onCheckedChange={checked => setFirstRowIsHeader(!!checked)}
                    />
                    <Label htmlFor="first-row-header">First row contains column headers</Label>
                  </div>

                  <div className="text-muted-foreground flex items-center gap-4 text-sm">
                    <span>Rows: {preview.totalRows.toLocaleString()}</span>
                    <span>Columns: {preview.columns.length}</span>
                  </div>
                </div>
              </Card>

              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setStep('upload')}>
                Back
              </Button>
              <Button onClick={handleUpload} disabled={!listName.trim()}>
                Import List
              </Button>
            </DialogFooter>
          </>
        )}

        {(step === 'uploading' || step === 'processing') && (
          <>
            <DialogHeader>
              <DialogTitle>{step === 'uploading' ? 'Uploading...' : 'Processing...'}</DialogTitle>
              <DialogDescription>
                {step === 'uploading'
                  ? 'Uploading your CSV file and starting the import process.'
                  : 'Processing your CSV data. This may take a few minutes for large files.'}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col items-center py-8">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-muted-foreground mt-4 text-sm">
                {step === 'uploading'
                  ? 'Uploading file...'
                  : processedRows > 0
                    ? `Processed ${processedRows.toLocaleString()}${
                        preview?.totalRows
                          ? ` of ~${preview.totalRows.toLocaleString()}`
                          : ''
                      } rows...`
                    : 'Starting import...'}
              </p>
              {step === 'processing' && processedRows > 0 && preview?.totalRows ? (
                <div className="bg-muted mt-3 h-2 w-64 overflow-hidden rounded-full">
                  <div
                    className="bg-primary h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, (processedRows / preview.totalRows) * 100)}%`,
                    }}
                  />
                </div>
              ) : null}
              {jobId && <p className="text-muted-foreground/70 mt-2 text-xs">Job ID: {jobId}</p>}
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </>
        )}

        {step === 'redirecting' && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-500" />
                Import Successful!
              </DialogTitle>
              <DialogDescription>
                Your CSV has been imported successfully. Redirecting to your data list...
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col items-center py-8">
              <div className="relative">
                <CheckCircle className="h-12 w-12 text-green-500" />
              </div>
              <div className="text-muted-foreground mt-6 flex items-center gap-2 text-sm">
                <span>Redirecting</span>
              </div>
              <div className="mt-4 flex gap-1">
                <div className="h-1 w-1 animate-bounce rounded-full bg-green-500 [animation-delay:-0.3s]"></div>
                <div className="h-1 w-1 animate-bounce rounded-full bg-green-500 [animation-delay:-0.15s]"></div>
                <div className="h-1 w-1 animate-bounce rounded-full bg-green-500"></div>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
