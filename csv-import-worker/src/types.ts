import { z } from "zod";

// Cloudflare Workers environment bindings
export type Bindings = {
  CSV_BUCKET: R2Bucket;
  DATABASE_URL: string;
  QSTASH_CURRENT_SIGNING_KEY: string;
  QSTASH_NEXT_SIGNING_KEY: string;
  QSTASH_TOKEN: string;
  QSTASH_SELF_URL: string;
  UPSTASH_REDIS_REST_URL: string;
  UPSTASH_REDIS_REST_TOKEN: string;
  DELETE_R2_AFTER_IMPORT: string;
};

// Column type definition
export type ColumnType = "string" | "jsonb";

// Base Zod schemas
const ColumnTypeSchema = z.enum(["string", "jsonb"]);

const ColumnSchema = z.object({
  name: z.string(),
  key: z.string(),
  type: ColumnTypeSchema,
  order: z.number(),
});

const R2Schema = z.object({
  bucket: z.string(),
  key: z.string(),
  contentType: z.string().optional(),
  size: z.number().optional(),
});

// EnqueuePayload schema - matches client/Vercel
export const EnqueuePayloadSchema = z.object({
  jobId: z.string().uuid(),
  listName: z.string().min(1).max(100),
  firstRowIsHeader: z.boolean(),
  columns: z.array(ColumnSchema).min(1),
  r2: R2Schema,
  totalRows: z.number().optional(),
});

// WorkerMessage schema - EnqueuePayload + additional fields
export const WorkerMessageSchema = EnqueuePayloadSchema.extend({
  userId: z.string(),
  requestedAt: z.string(),
  // Continuation fields (present on self-enqueue, absent on first invocation)
  listId: z.string().optional(),
  processedRows: z.number().optional(),
});

// JobStatus schema
export const JobStatusSchema = z.object({
  jobId: z.string(),
  state: z.enum(["queued", "running", "succeeded", "failed"]),
  userId: z.string().optional(),
  listId: z.string().optional(),
  error: z.string().optional(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  processedRows: z.number().optional(),
  totalRows: z.number().optional(),
});

// TypeScript types inferred from schemas
export type EnqueuePayload = z.infer<typeof EnqueuePayloadSchema>;
export type WorkerMessage = z.infer<typeof WorkerMessageSchema>;
export type JobStatus = z.infer<typeof JobStatusSchema>;
export type Column = z.infer<typeof ColumnSchema>;
export type R2Config = z.infer<typeof R2Schema>;

// Constants
export const INSERT_BATCH_SIZE = 250;
export const PROGRESS_REPORT_INTERVAL = 5000;
export const MAX_FILE_SIZE = 200 * 1024 * 1024; // 200MB
export const CPU_TIME_LIMIT_MS = 10_000; // Stop processing at 10s wall clock (conservative — CF CPU limit counts differently)
export const TIME_CHECK_INTERVAL = 50; // Check elapsed time every N rows

// Helper functions for header normalization (should match client-side logic)
export function stripBom(str: string): string {
  // Strip BOM if present (0xFEFF)
  return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
}

export function normalizeHeader(header: string): string {
  return stripBom(header.trim());
}
