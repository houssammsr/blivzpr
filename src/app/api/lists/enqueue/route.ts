import { NextRequest, NextResponse } from 'next/server';
import { Client } from '@upstash/qstash';
import { Redis } from '@upstash/redis';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { type ColumnType } from '@/lib/csv/infer-column-types';

// QStash and Redis Configuration
const QSTASH_TOKEN = process.env.QSTASH_TOKEN;
const QSTASH_URL = process.env.QSTASH_URL || 'https://qstash-us-east-1.upstash.io';
const QSTASH_WORKER_URL = process.env.QSTASH_WORKER_URL;
const UPSTASH_REDIS_REST_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_REDIS_REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN; 

if (!QSTASH_TOKEN || !QSTASH_WORKER_URL) {
  throw new Error('Missing QStash configuration environment variables');
}

if (!UPSTASH_REDIS_REST_URL || !UPSTASH_REDIS_REST_TOKEN) {
  throw new Error('Missing Redis configuration environment variables');
}

// Initialize clients
const qstash = new Client({
  token: QSTASH_TOKEN,
  baseUrl: QSTASH_URL,
});
const redis = new Redis({
  url: UPSTASH_REDIS_REST_URL,
  token: UPSTASH_REDIS_REST_TOKEN,
});

// Type definitions matching the plan
interface EnqueuePayload {
  jobId: string;
  listName: string;
  firstRowIsHeader: boolean;
  columns: {
    name: string;
    key: string;
    type: ColumnType;
    order: number;
  }[];
  totalRows?: number;
  r2: {
    bucket: string;
    key: string;
    contentType?: string;
    size?: number;
  };
}

interface WorkerMessage extends EnqueuePayload {
  userId: string;
  requestedAt: string;
}

interface JobStatus {
  jobId: string;
  state: 'queued' | 'running' | 'succeeded' | 'failed';
  userId: string;
  listId?: string;
  error?: string;
  startedAt?: string;
  finishedAt?: string;
  processedRows?: number;
  totalRows?: number;
}

export async function POST(request: NextRequest) {
  try {
    // Authenticate user
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session?.user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    // Parse request body
    const body: EnqueuePayload = await request.json();
    const { jobId, listName, firstRowIsHeader, columns, r2 } = body;

    // Validate request
    if (!jobId || !listName || columns === undefined || firstRowIsHeader === undefined || !r2) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Validate jobId format
    if (typeof jobId !== 'string' || jobId.length < 10) {
      return NextResponse.json({ error: 'Invalid jobId format' }, { status: 400 });
    }

    // Validate list name
    if (typeof listName !== 'string' || listName.trim().length < 1 || listName.length > 100) {
      return NextResponse.json(
        { error: 'List name must be 1-100 characters long' },
        { status: 400 },
      );
    }

    // Validate columns
    if (!Array.isArray(columns) || columns.length === 0) {
      return NextResponse.json({ error: 'At least one column is required' }, { status: 400 });
    }

    // Validate column structure
    for (const col of columns) {
      if (!col.name || !col.key || !col.type || typeof col.order !== 'number') {
        return NextResponse.json({ error: 'Invalid column structure' }, { status: 400 });
      }

      if (!['string', 'jsonb'].includes(col.type)) {
        return NextResponse.json(
          { error: 'Invalid column type. Must be string or jsonb' },
          { status: 400 },
        );
      }
    }

    // Validate R2 configuration
    if (!r2.bucket || !r2.key) {
      return NextResponse.json({ error: 'Invalid R2 configuration' }, { status: 400 });
    }

    // Check for duplicate job ID
    const existingJob = await redis.get(`job:${jobId}`);
    if (existingJob) {
      return NextResponse.json({ error: 'Job ID already exists' }, { status: 409 });
    }

    // Create initial job status
    const initialJobStatus: JobStatus = {
      jobId,
      state: 'queued',
      userId: session.user.id,
      startedAt: new Date().toISOString(),
      totalRows: body.totalRows,
    };

    // Store job status in Redis with 24-hour TTL
    await redis.setex(`job:${jobId}`, 86400, JSON.stringify(initialJobStatus));

    // Prepare worker message
    const workerMessage: WorkerMessage = {
      ...body,
      userId: session.user.id,
      requestedAt: new Date().toISOString(),
    };

    // Enqueue job to QStash
    const messageResult = await qstash.publishJSON({
      url: QSTASH_WORKER_URL!,
      body: workerMessage,
      headers: {
        'Content-Type': 'application/json',
      },
      // Add retry configuration
      retries: 3,
      delay: 5, // 5 seconds delay
    });

    // Log successful enqueue
    console.log('CSV import job enqueued:', {
      jobId,
      listName,
      userId: session.user.id,
      qstashResult: messageResult,
      r2Key: r2.key,
      columnsCount: columns.length,
    });

    return NextResponse.json({
      jobId,
      status: 'queued',
      message: 'CSV import job has been queued for processing',
    });
  } catch (error) {
    console.error('Error enqueueing CSV import job:', error);

    // Try to update job status to failed if we have a jobId
    const body = await request.json().catch(() => ({}));
    // Try to get session for ownership attribution
    let userIdForFailure = 'unknown';
    try {
      const session = await auth.api.getSession({ headers: await headers() });
      if (session?.user?.id) userIdForFailure = session.user.id;
    } catch {}
    if (body.jobId) {
      try {
        const failedJobStatus: JobStatus = {
          jobId: body.jobId,
          state: 'failed',
          error: 'Failed to enqueue job',
          finishedAt: new Date().toISOString(),
          userId: userIdForFailure,
        };
        await redis.setex(`job:${body.jobId}`, 86400, JSON.stringify(failedJobStatus));
      } catch (redisError) {
        console.error('Failed to update job status in Redis:', redisError);
      }
    }

    return NextResponse.json({ error: 'Failed to enqueue CSV import job' }, { status: 500 });
  }
}

// Export route segment config
export const runtime = 'nodejs';
