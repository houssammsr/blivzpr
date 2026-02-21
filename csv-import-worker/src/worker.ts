import { parse } from "csv-parse/browser/esm";
import { eq, sql } from "drizzle-orm";
import { getDb, type Db } from "./db/drizzle";
import { lists, listColumns, listRows } from "./db/schema";
import { getObjectStream, deleteObject } from "./r2";
import { createStatusClient, type StatusClient } from "./status";
import {
  type WorkerMessage,
  type Bindings,
  type Column,
  INSERT_BATCH_SIZE,
  PROGRESS_REPORT_INTERVAL,
  MAX_FILE_SIZE,
  CPU_TIME_LIMIT_MS,
} from "./types";

/**
 * Self-enqueue a continuation message via QStash.
 */
async function selfEnqueue(
  env: Bindings,
  message: WorkerMessage
): Promise<void> {
  const url = `https://qstash.upstash.io/v2/publish/${encodeURIComponent(env.QSTASH_SELF_URL)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.QSTASH_TOKEN}`,
      "Content-Type": "application/json",
      "Upstash-Retries": "3",
    },
    body: JSON.stringify(message),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to self-enqueue: ${response.status} ${text}`);
  }
}

/**
 * Process a CSV import job.
 * Supports self-chaining: if the CPU time limit is approached,
 * the worker saves progress and re-enqueues itself via QStash.
 */
export async function processImport(
  message: WorkerMessage,
  env: Bindings
): Promise<void> {
  const { jobId, listName, firstRowIsHeader, columns, r2, userId } = message;
  const isContinuation = !!message.listId;

  const db = getDb(env.DATABASE_URL);
  const status = createStatusClient(
    env.UPSTASH_REDIS_REST_URL,
    env.UPSTASH_REDIS_REST_TOKEN
  );

  const startTime = performance.now();

  try {
    let listId: string;

    if (!isContinuation) {
      // Phase 1: Create list + columns in a small transaction
      await status.markRunning(jobId);

      const result = await db.transaction(async (tx) => {
        let newList;
        try {
          [newList] = await tx
            .insert(lists)
            .values({ userId, name: listName, jobId })
            .returning({ id: lists.id });
        } catch (error: any) {
          if (error.code === "23505") {
            const existingList = await tx
              .select({ id: lists.id })
              .from(lists)
              .where(eq(lists.jobId, jobId))
              .limit(1);

            if (existingList.length > 0) {
              return { listId: existingList[0].id, alreadyExists: true };
            }
          }
          throw error;
        }

        const columnData = columns.map((col) => ({
          listId: newList.id,
          name: col.name,
          key: col.key,
          type: col.type,
          order: col.order,
        }));
        await tx.insert(listColumns).values(columnData);

        return { listId: newList.id, alreadyExists: false };
      });

      listId = result.listId;

      if (result.alreadyExists) {
        const existingStatus = await status.getJobStatus(jobId);
        if (existingStatus?.state === "succeeded") {
          return; // Already completed
        }
      }
    } else {
      listId = message.listId!;
    }

    // Phase 2: Process rows with per-batch commits and time awareness
    // Count existing rows in DB for idempotent resume (handles crash mid-batch)
    const [{ count }] = await db
      .select({ count: sql<number>`cast(count(*) as integer)` })
      .from(listRows)
      .where(eq(listRows.listId, listId));
    const processedRows = Number(count);

    const { body: csvBody } = await getObjectStream(
      env.CSV_BUCKET,
      r2.key,
      MAX_FILE_SIZE
    );

    // from_line is 1-indexed: skip header (if present) + already-processed rows
    const fromLine = (firstRowIsHeader ? 2 : 1) + processedRows;

    const result = await processCsvRows({
      body: csvBody,
      listId,
      columns,
      fromLine,
      initialProcessedRows: processedRows,
      jobId,
      db,
      status,
      startTime,
    });

    if (result.completed) {
      await status.markSucceeded(jobId, listId);
      if (env.DELETE_R2_AFTER_IMPORT === "true") {
        await deleteObject(env.CSV_BUCKET, r2.key);
      }
    } else {
      // Time limit approaching — self-enqueue continuation
      await selfEnqueue(env, {
        ...message,
        listId,
        processedRows: result.processedRows,
      });
    }
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Unknown error during CSV import";
    console.error(`Failed to process CSV import job ${jobId}:`, error);
    await status.markFailed(jobId, errorMessage);
    throw error;
  }
}

/**
 * Build a row data object from a parsed CSV record.
 */
function buildRowData(
  record: Record<string, string>,
  columnMap: Map<string, Column>
): Record<string, any> | null {
  const hasData = Object.values(record).some(
    (value) => value != null && String(value).trim() !== ""
  );
  if (!hasData) return null;

  const dataObj: Record<string, any> = {};

  for (const [columnName, rawValue] of Object.entries(record)) {
    const column = columnMap.get(columnName);
    if (!column) continue;

    const trimmedValue =
      typeof rawValue === "string" ? rawValue.trim() : rawValue;

    if (column.type === "jsonb" && trimmedValue) {
      try {
        const firstChar = String(trimmedValue).match(/\S/)?.[0];
        if (firstChar === "{" || firstChar === "[") {
          const parsed = JSON.parse(String(trimmedValue));
          if (
            parsed !== null &&
            (Array.isArray(parsed) || typeof parsed === "object")
          ) {
            dataObj[column.key] = parsed;
          } else {
            dataObj[column.key] = trimmedValue;
          }
        } else {
          dataObj[column.key] = trimmedValue;
        }
      } catch {
        throw new Error(
          `Invalid JSON in column "${column.name}": ${trimmedValue}`
        );
      }
    } else {
      dataObj[column.key] = trimmedValue || null;
    }
  }

  return dataObj;
}

interface ProcessResult {
  completed: boolean;
  processedRows: number;
}

/**
 * Process CSV rows with per-batch commits and time-aware self-chaining.
 */
async function processCsvRows(opts: {
  body: ReadableStream;
  listId: string;
  columns: Column[];
  fromLine: number;
  initialProcessedRows: number;
  jobId: string;
  db: Db;
  status: StatusClient;
  startTime: number;
}): Promise<ProcessResult> {
  const {
    body,
    listId,
    columns,
    fromLine,
    initialProcessedRows,
    jobId,
    db,
    status,
    startTime,
  } = opts;

  const reader = body.getReader();
  const decoder = new TextDecoder();
  const columnMap = new Map(columns.map((col) => [col.name, col]));

  let processedRows = initialProcessedRows;
  let batch: Array<{ listId: string; data: Record<string, any> }> = [];
  let timeExceeded = false;

  const parser = parse({
    columns: columns.map((col) => col.name),
    trim: true,
    skip_empty_lines: true,
    from_line: fromLine,
  });

  const processing = new Promise<ProcessResult>((resolve, reject) => {
    parser.on("readable", async function () {
      try {
        let record: Record<string, string> | null;
        while ((record = parser.read()) !== null) {
          if (timeExceeded) return;

          const dataObj = buildRowData(record, columnMap);
          if (!dataObj) continue;

          batch.push({ listId, data: dataObj });
          processedRows++;

          if (batch.length >= INSERT_BATCH_SIZE) {
            // Check CPU time before committing this batch
            const elapsed = performance.now() - startTime;
            if (elapsed >= CPU_TIME_LIMIT_MS) {
              // Flush current batch and signal continuation
              await db.insert(listRows).values(batch);
              batch = [];
              await status.reportProgress(jobId, processedRows);
              timeExceeded = true;
              parser.destroy();
              reader.cancel().catch(() => {});
              resolve({ completed: false, processedRows });
              return;
            }

            await db.insert(listRows).values(batch);
            batch = [];

            if (processedRows % PROGRESS_REPORT_INTERVAL === 0) {
              await status.reportProgress(jobId, processedRows);
            }
          }
        }
      } catch (err) {
        parser.destroy(err instanceof Error ? err : new Error(String(err)));
      }
    });

    parser.on("error", (err) => {
      if (timeExceeded) return; // Already resolved
      reject(new Error(`CSV parsing error: ${err.message}`));
    });

    parser.on("end", async () => {
      if (timeExceeded) return; // Already resolved
      try {
        if (batch.length > 0) {
          await db.insert(listRows).values(batch);
        }
        await status.reportProgress(jobId, processedRows);
        resolve({ completed: true, processedRows });
      } catch (err) {
        reject(err);
      }
    });
  });

  // Feed R2 stream chunks to the parser with backpressure
  try {
    while (true) {
      if (timeExceeded) break;
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      if (!parser.write(chunk)) {
        await new Promise<void>((resolve) => parser.once("drain", resolve));
      }
    }
    if (!timeExceeded) {
      const remaining = decoder.decode();
      if (remaining) parser.write(remaining);
      parser.end();
    }
  } catch (err) {
    if (!timeExceeded) {
      parser.destroy(err instanceof Error ? err : new Error(String(err)));
    }
  }

  return processing;
}
