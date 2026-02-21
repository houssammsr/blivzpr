import { Redis } from '@upstash/redis';
import { type JobStatus } from './types';

export type StatusClient = ReturnType<typeof createStatusClient>;

/**
 * Create a status client bound to specific Redis credentials.
 * Uses an in-memory cache to avoid redundant Redis GET calls.
 */
export function createStatusClient(redisUrl: string, redisToken: string) {
  const redis = new Redis({ url: redisUrl, token: redisToken });
  const cache = new Map<string, JobStatus>();

  async function getJobStatus(jobId: string): Promise<JobStatus | null> {
    const cached = cache.get(jobId);
    if (cached) return cached;

    try {
      const status = await redis.get(`job:${jobId}`);
      if (!status) return null;

      const parsed = typeof status === 'object'
        ? (status as JobStatus)
        : JSON.parse(status as string) as JobStatus;

      cache.set(jobId, parsed);
      return parsed;
    } catch (error) {
      console.error(`Failed to get job status for ${jobId}:`, error);
      return null;
    }
  }

  async function updateJobStatus(jobId: string, updates: Partial<JobStatus>): Promise<void> {
    try {
      // Read from cache instead of Redis GET
      const currentStatus = cache.get(jobId) ?? await getJobStatus(jobId);

      const updatedStatus: JobStatus = {
        jobId,
        state: 'queued',
        ...currentStatus,
        ...updates,
      };

      cache.set(jobId, updatedStatus);
      await redis.setex(`job:${jobId}`, 86400, JSON.stringify(updatedStatus));
    } catch (error) {
      console.error(`Failed to update job status for ${jobId}:`, error);
      throw error;
    }
  }

  return {
    getJobStatus,
    updateJobStatus,

    markRunning(jobId: string) {
      return updateJobStatus(jobId, {
        state: 'running',
        startedAt: new Date().toISOString(),
      });
    },

    reportProgress(jobId: string, processedRows: number) {
      return updateJobStatus(jobId, { processedRows });
    },

    markSucceeded(jobId: string, listId: string) {
      return updateJobStatus(jobId, {
        state: 'succeeded',
        listId,
        finishedAt: new Date().toISOString(),
      });
    },

    markFailed(jobId: string, error: string) {
      return updateJobStatus(jobId, {
        state: 'failed',
        error,
        finishedAt: new Date().toISOString(),
      });
    },

    async isJobCompleted(jobId: string): Promise<boolean> {
      const status = await getJobStatus(jobId);
      return status?.state === 'succeeded' || status?.state === 'failed';
    },
  };
}
