/**
 * AWS Enrichment API Client
 * Handles communication with AWS Lambda enrichment system
 */

import { fetchAndStoreBearerToken } from '@/lib/fetch-bearer-token';
import { signOut } from '@/lib/auth-client';

// Request types matching AWS Lambda EnrichmentRequest model
export type RowData = {
  rowId: string;
  rowIndex: number;
  data: Record<string, any>;
};

export type HttpApiConfig = {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  urlTemplate: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  bodyTemplate?: unknown;
  removeEmptyFields?: boolean;
  response?: {
    mode: 'json_path' | 'raw_json' | 'raw_text' | 'status_code';
    path?: string;
  };
  rateLimit?: { limit: number; durationMs: number };
  timeoutMs?: number;
};

export type IntegrationInputMapping = {
  columnKey: string;
  columnName: string;
  path?: string;
};

export type IntegrationConfig = {
  integrationKey: string;
  connectionId: string;
  inputMappings: Record<string, IntegrationInputMapping>;
};

export type EnrichmentJobRequest = {
  listId: string;
  rows: RowData[];
  prompt: string;
  taskType: 'raven' | 'falcon' | 'falcon_v2' | 'aitext' | 'eagle' | 'hawk' | 'scrape_answer' | 'http_api' | 'integration' | 'enrichment';
  columnKey: string;
  sourceColumns?: Record<string, string>;
  aiProvider?: string;
  defaultModel?: string;
  fastModel?: string;
  reasoningModel?: string;
  useBYOK?: boolean;  // If true, use user's encrypted API key; if false, use system API key
  // HTTP API specific fields
  httpApiConfig?: HttpApiConfig;
  connectionId?: string;
  // Integration specific fields
  integrationConfig?: IntegrationConfig;
  batchSize?: number;
  priority?: 'low' | 'medium' | 'high';
  webhookUrl?: string;
};

export type EnrichmentJobResponse = {
  jobId: string;
  totalTasks: number;
  status: string;
  estimatedCompletionMinutes: number;
  websocketUrl: string;
  createdAt: string;
};

export type EnrichmentError = {
  error: string;
  errorCode?: string;
  requestId?: string;
};

/**
 * Get bearer token from localStorage
 */
function getBearerToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('bearer_token');
}

/**
 * Submit an enrichment job to AWS Lambda
 */
export async function submitEnrichmentJob(
  request: EnrichmentJobRequest
): Promise<EnrichmentJobResponse> {
  const apiUrl =
    process.env.NEXT_PUBLIC_AWS_ENRICHMENT_API_URL ||
    '';

  let bearerToken = getBearerToken();

  // If no bearer token is present yet, try to fetch it via Better Auth session
  if (!bearerToken) {
    try {
      const fetched = await fetchAndStoreBearerToken();
      if (fetched) {
        bearerToken = getBearerToken();
      }
    } catch (error) {
      console.error('[AWS Enrichment] Failed to fetch bearer token', error);
    }
  }

  if (!bearerToken) {
    throw new Error('Not authenticated. Please sign in again.');
  }

  console.log('[AWS Enrichment] Submitting job:', {
    taskType: request.taskType,
    rowCount: request.rows.length,
    provider: request.aiProvider,
  });

  const response = await fetch(`${apiUrl}/api/enrich`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    if (response.status === 401) {
      // Clear invalid token and sign the user out to invalidate Better Auth session
      if (typeof window !== 'undefined') {
        localStorage.removeItem('bearer_token');

        try {
          await signOut();
        } catch (err) {
          console.error('[AWS Enrichment] Failed to sign out after 401', err);
        }

        // Redirect to login with return URL
        const returnUrl = encodeURIComponent(
          window.location.pathname + window.location.search
        );
        window.location.href = `/login?error=session_expired&returnTo=${returnUrl}`;
      }

      throw new Error('Session expired. Redirecting to login...');
    }

    let errorData: EnrichmentError;
    try {
      errorData = await response.json();
    } catch {
      throw new Error(`Request failed with status ${response.status}`);
    }

    throw new Error(errorData.error || 'Failed to submit enrichment job');
  }

  const data: EnrichmentJobResponse = await response.json();

  console.log('[AWS Enrichment] Job submitted successfully:', {
    jobId: data.jobId,
    totalTasks: data.totalTasks,
    estimatedMinutes: data.estimatedCompletionMinutes,
  });

  return data;
}

/**
 * Get WebSocket URL for a job
 */
export function getWebSocketUrl(jobId: string): string {
  const wsUrl =
    process.env.NEXT_PUBLIC_AWS_WEBSOCKET_URL ||
    '';

  const bearerToken = getBearerToken();
  if (!bearerToken) {
    throw new Error('Not authenticated');
  }

  // WebSocket authentication via query parameters
  return `${wsUrl}?token=${encodeURIComponent(bearerToken)}&jobId=${encodeURIComponent(jobId)}`;
}

/**
 * Check API health
 */
export async function checkApiHealth(): Promise<boolean> {
  try {
    const apiUrl =
      process.env.NEXT_PUBLIC_AWS_ENRICHMENT_API_URL ||
      '';

    const response = await fetch(`${apiUrl}/api/health`, {
      method: 'GET',
    });

    return response.ok;
  } catch (error) {
    console.error('[AWS Enrichment] Health check failed:', error);
    return false;
  }
}

