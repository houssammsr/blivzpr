/**
 * WebSocket hook for real-time enrichment updates from AWS Lambda
 */

import { useEffect, useRef, useCallback, useState } from 'react';

export type TaskUpdate = {
  type: 'task_completed' | 'task_failed' | 'task_started' | 'task_update';
  jobId: string;
  taskId: string;
  rowId?: string;
  columnKey?: string;
  status: string;
  result?: {
    value: string;
    sources?: Array<{ title: string; url: string }>;
  };
  error?: string;
  timestamp: string;
};

export type JobUpdate = {
  type: 'job_progress' | 'job_completed';
  jobId: string;
  status?: string;
  progress?: {
    completed: number;
    total: number;
    failed: number;
    percentage: number;
  };
  summary?: {
    total: number;
    completed: number;
    failed: number;
  };
  timestamp: string;
};

export type WebSocketMessage = TaskUpdate | JobUpdate;

type WebSocketStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export type UseEnrichmentWebSocketOptions = {
  jobId: string;
  websocketUrl: string;
  onTaskUpdate?: (update: TaskUpdate) => void;
  onJobProgress?: (update: JobUpdate) => void;
  onJobComplete?: (update: JobUpdate) => void;
  onError?: (error: Event) => void;
  autoReconnect?: boolean;
};

export function useEnrichmentWebSocket({
  jobId,
  websocketUrl,
  onTaskUpdate,
  onJobProgress,
  onJobComplete,
  onError,
  autoReconnect = true,
}: UseEnrichmentWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const [status, setStatus] = useState<WebSocketStatus>('disconnected');
  const [isConnecting, setIsConnecting] = useState(false);

  const taskUpdateRef = useRef<typeof onTaskUpdate | undefined>(undefined);
  const jobProgressRef = useRef<typeof onJobProgress | undefined>(undefined);
  const jobCompleteRef = useRef<typeof onJobComplete | undefined>(undefined);
  const errorHandlerRef = useRef<typeof onError | undefined>(undefined);

  useEffect(() => {
    taskUpdateRef.current = onTaskUpdate;
    jobProgressRef.current = onJobProgress;
    jobCompleteRef.current = onJobComplete;
    errorHandlerRef.current = onError;
  }, [onTaskUpdate, onJobProgress, onJobComplete, onError]);

  const connect = useCallback(() => {
    // Skip connection if no job ID or WebSocket URL
    if (!jobId || !websocketUrl) {
      console.log('[WebSocket] Skipping connection - no active job');
      setStatus('disconnected');
      return;
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      console.log('[WebSocket] Already connected');
      return;
    }

    setIsConnecting(true);
    setStatus('connecting');

    console.log('[WebSocket] Connecting to:', websocketUrl);

    try {
      const ws = new WebSocket(websocketUrl);

      ws.onopen = () => {
        console.log('[WebSocket] ✅ Connected successfully for job:', jobId);
        setStatus('connected');
        setIsConnecting(false);
        reconnectAttemptsRef.current = 0; // Reset on successful connection
      };

      ws.onmessage = event => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          console.log('[WebSocket] 📨 Message received:', message.type, message);

          if (message.type === 'task_completed' || message.type === 'task_failed' || message.type === 'task_started' || message.type === 'task_update') {
            taskUpdateRef.current?.(message as TaskUpdate);
          } else if (message.type === 'job_progress') {
            jobProgressRef.current?.(message as JobUpdate);
          } else if (message.type === 'job_completed') {
            jobCompleteRef.current?.(message as JobUpdate);
          }
        } catch (error) {
          console.error('[WebSocket] Error parsing message:', error);
        }
      };

      ws.onerror = errorEvent => {
        console.error('[WebSocket] ❌ Error:', errorEvent);
        setStatus('error');
        setIsConnecting(false);
        errorHandlerRef.current?.(errorEvent);
      };

      ws.onclose = closeEvent => {
        console.log('[WebSocket] 🔌 Disconnected:', closeEvent.code, closeEvent.reason);
        setStatus('disconnected');
        setIsConnecting(false);

        // Auto-reconnect if enabled and not a normal closure (1000 = normal, 1001 = going away)
        if (autoReconnect && closeEvent.code !== 1000 && closeEvent.code !== 1001) {
          const maxAttempts = 8; // Max 8 attempts (up to ~4 minutes total)

          if (reconnectAttemptsRef.current < maxAttempts) {
            // Exponential backoff: 1s, 2s, 4s, 8s, 16s, 30s, 30s, 30s
            const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current), 30000);
            reconnectAttemptsRef.current += 1;

            console.log(
              `[WebSocket] Attempting reconnect ${reconnectAttemptsRef.current}/${maxAttempts} in ${delay/1000}s...`
            );

            reconnectTimeoutRef.current = setTimeout(() => {
              connect();
            }, delay);
          } else {
            console.error('[WebSocket] Max reconnection attempts reached. Please refresh the page.');
            setStatus('error');
            errorHandlerRef.current?.(new Event('Max reconnection attempts reached'));
          }
        }
      };

      wsRef.current = ws;
    } catch (error) {
      console.error('[WebSocket] Failed to create connection:', error);
      setStatus('error');
      setIsConnecting(false);
    }
  }, [websocketUrl, jobId, autoReconnect]);

  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    if (wsRef.current) {
      console.log('[WebSocket] Disconnecting...');
      wsRef.current.close(1000, 'Client disconnect');
      wsRef.current = null;
    }

    setStatus('disconnected');
  }, []);

  // Auto-connect on mount
  useEffect(() => {
    connect();

    // Cleanup on unmount
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  return {
    status,
    connect,
    disconnect,
    isConnected: status === 'connected',
  };
}

