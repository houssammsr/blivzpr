import { Redis } from '@upstash/redis';
import { type JobStatus } from './types';

export type StatusClient = ReturnType<typeof createStatusClient>;

/**
 * Create a status client bound to specific Redis credentials.
 * On CF Workers, env vars are per-request — no global process.env.
 */
export function createStatusClient(redisUrl: string, redisToken: string) {
  const redis = new Redis({ url: redisUrl, token: redisToken });

  async function getJobStatus(jobId: string): Promise<JobStatus | null> {
    try {
      const status = await redis.get(`job:${jobId}`);

      if (!status) {
        return null;
      }

      // @upstash/redis auto-deserializes JSON, so the value is already an object
      if (typeof status === 'object') {
        return status as JobStatus;
      }

      // Fallback for string values
      return JSON.parse(status as string) as JobStatus;
    } catch (error) {
      console.error(`Failed to get job status for ${jobId}:`, error);
      return null;
    }
  }

  async function updateJobStatus(jobId: string, updates: Partial<JobStatus>): Promise<void> {
    try {
      const currentStatus = await getJobStatus(jobId);

      if (!currentStatus) {
        console.warn(`Job ${jobId} not found in Redis, creating new status`);
      }

      const updatedStatus: JobStatus = {
        jobId,
        state: 'queued',
        ...currentStatus,
        ...updates,
      };

      await redis.setex(`job:${jobId}`, 86400, JSON.stringify(updatedStatus));

      console.log(`Updated job status for ${jobId}:`, {
        state: updatedStatus.state,
        processedRows: updatedStatus.processedRows,
        listId: updatedStatus.listId,
        error: updatedStatus.error,
      });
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
