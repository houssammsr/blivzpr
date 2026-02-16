import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';

// Redis Configuration
const UPSTASH_REDIS_REST_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_REDIS_REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

if (!UPSTASH_REDIS_REST_URL || !UPSTASH_REDIS_REST_TOKEN) {
  throw new Error('Missing Redis configuration environment variables');
}

// Initialize Redis client
const redis = new Redis({
  url: UPSTASH_REDIS_REST_URL,
  token: UPSTASH_REDIS_REST_TOKEN,
});

// Type definitions
interface JobStatus {
  jobId: string;
  state: 'queued' | 'running' | 'succeeded' | 'failed';
  userId: string;
  listId?: string;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
  processedRows?: number;
}

interface RouteParams {
  params: Promise<{
    jobId: string;
  }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    // Authenticate user
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session?.user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { jobId } = await params;

    // Validate jobId
    if (!jobId || typeof jobId !== 'string') {
      return NextResponse.json({ error: 'Invalid job ID' }, { status: 400 });
    }

    // Get job status from Redis
    const jobStatusString = await redis.get(`job:${jobId}`);

    if (!jobStatusString) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    // Parse job status - handle both string and object cases
    let jobStatus: JobStatus;
    try {
      // If Redis client already deserialized it to an object, use it directly
      if (typeof jobStatusString === 'object' && jobStatusString !== null) {
        jobStatus = jobStatusString as JobStatus;
      } else {
        // If it's a string, parse it as JSON
        jobStatus = JSON.parse(jobStatusString as string);
      }
    } catch (parseError) {
      console.error('Failed to parse job status:', parseError);
      console.error('Raw value that failed to parse:', jobStatusString);
      return NextResponse.json({ error: 'Invalid job status data' }, { status: 500 });
    }

    // Security check: Only allow access to jobs for the current user
    if (jobStatus.userId && jobStatus.userId !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Calculate elapsed time if job is running
    const response: JobStatus & { elapsedSeconds?: number } = { ...jobStatus };

    if (jobStatus.startedAt && jobStatus.state === 'running') {
      const startTime = new Date(jobStatus.startedAt).getTime();
      const currentTime = Date.now();
      response.elapsedSeconds = Math.floor((currentTime - startTime) / 1000);
    }

    // Log job status check
    console.log('Job status checked:', {
      jobId,
      state: jobStatus.state,
      userId: session.user.id,
      processedRows: jobStatus.processedRows,
    });

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching job status:', error);

    return NextResponse.json({ error: 'Failed to fetch job status' }, { status: 500 });
  }
}

// Optional: Allow updating job status (for worker service)
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    // This endpoint would be called by the worker service
    // We should validate the request comes from our worker
    const workerSecret = request.headers.get('x-worker-secret');

    if (workerSecret !== process.env.WORKER_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { jobId } = await params;

    // Validate jobId
    if (!jobId || typeof jobId !== 'string') {
      return NextResponse.json({ error: 'Invalid job ID' }, { status: 400 });
    }

    // Parse request body
    const updateData: Partial<JobStatus> = await request.json();

    // Get existing job status
    const existingStatusString = await redis.get(`job:${jobId}`);

    if (!existingStatusString) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    // Handle both string and object cases for existing status
    const existingStatus =
      typeof existingStatusString === 'object' && existingStatusString !== null
        ? (existingStatusString as JobStatus)
        : (JSON.parse(existingStatusString as string) as JobStatus);

    // Update job status
    const updatedStatus: JobStatus = {
      ...existingStatus,
      ...updateData,
      jobId, // Ensure jobId is not overwritten
    };

    // Ensure the worker cannot overwrite ownership
    updatedStatus.userId = existingStatus.userId;

    // Store updated status with extended TTL if completed
    const ttl =
      updatedStatus.state === 'succeeded' || updatedStatus.state === 'failed'
        ? 86400 * 7 // Keep completed jobs for 7 days
        : 86400; // Keep running jobs for 1 day

    await redis.setex(`job:${jobId}`, ttl, JSON.stringify(updatedStatus));

    // Log job status update
    console.log('Job status updated:', {
      jobId,
      state: updatedStatus.state,
      processedRows: updatedStatus.processedRows,
      listId: updatedStatus.listId,
    });

    return NextResponse.json(updatedStatus);
  } catch (error) {
    console.error('Error updating job status:', error);

    return NextResponse.json({ error: 'Failed to update job status' }, { status: 500 });
  }
}

// Export route segment config
export const runtime = 'nodejs';
