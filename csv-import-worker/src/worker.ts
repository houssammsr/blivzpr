import { parse } from "csv-parse/browser/esm/sync";
import { eq, sql } from "drizzle-orm";
import { getDb } from "./db/drizzle";
import { lists, listColumns, listRows } from "./db/schema";
import { getObjectStream, deleteObject } from "./r2";
import { createStatusClient } from "./status";
import {
  type WorkerMessage,
  type Bindings,
  type Column,
  INSERT_BATCH_SIZE,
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
  const url = `https://qstash-us-east-1.upstash.io/v2/publish/${encodeURIComponent(env.QSTASH_SELF_URL)}`;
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

      // Check if list already exists for this jobId (idempotency on retry)
      const existingList = await db
        .select({ id: lists.id })
        .from(lists)
        .where(eq(lists.jobId, jobId))
        .limit(1);

      let createResult: { listId: string; alreadyExists: boolean };

      if (existingList.length > 0) {
        createResult = { listId: existingList[0].id, alreadyExists: true };
      } else {
        const txResult = await db.transaction(async (tx) => {
          const [newList] = await tx
            .insert(lists)
            .values({ userId, name: listName, jobId })
            .returning({ id: lists.id });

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
        createResult = txResult;
      }

      listId = createResult.listId;

      if (createResult.alreadyExists) {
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
    const alreadyProcessed = Number(count);

    // Read entire CSV from R2 into memory (max 200MB)
    const { body: csvBody } = await getObjectStream(
      env.CSV_BUCKET,
      r2.key,
      MAX_FILE_SIZE
    );
    const csvText = await new Response(csvBody).text();

    // Split into lines, determine which to skip
    const dataStartLine = firstRowIsHeader ? 1 : 0; // 0-indexed
    const lines = csvText.split("\n");
    const headerLine = firstRowIsHeader ? lines[0] : undefined;
    const dataLines = lines.slice(dataStartLine);

    // Skip already-processed rows
    const remainingLines = dataLines.slice(alreadyProcessed);

    if (remainingLines.length === 0) {
      await status.markSucceeded(jobId, listId);
      return;
    }

    // Process in small chunks with time checks between each
    const CHUNK_SIZE = 100; // Parse 100 lines at a time
    let processedRows = alreadyProcessed;
    let batch: Array<{ listId: string; data: Record<string, any> }> = [];
    const columnMap = new Map(columns.map((col) => [col.name, col]));

    for (let i = 0; i < remainingLines.length; i += CHUNK_SIZE) {
      // Time check before each chunk
      if (performance.now() - startTime >= CPU_TIME_LIMIT_MS) {
        // Flush remaining batch
        if (batch.length > 0) {
          await db.insert(listRows).values(batch);
          batch = [];
        }
        await status.reportProgress(jobId, processedRows);
        // Self-enqueue continuation
        await selfEnqueue(env, {
          ...message,
          listId,
          processedRows,
        });
        return;
      }

      // Build CSV string for this chunk (with header prepended)
      const chunkLines = remainingLines.slice(i, i + CHUNK_SIZE);
      const csvChunk = headerLine
        ? headerLine + "\n" + chunkLines.join("\n")
        : chunkLines.join("\n");

      // Parse chunk synchronously
      const records = parse(csvChunk, {
        columns: columns.map((col) => col.name),
        trim: true,
        skip_empty_lines: true,
        from_line: headerLine ? 2 : 1,
      }) as Record<string, string>[];

      for (const record of records) {
        const dataObj = buildRowData(record, columnMap);
        if (!dataObj) continue;

        batch.push({ listId, data: dataObj });
        processedRows++;

        if (batch.length >= INSERT_BATCH_SIZE) {
          await db.insert(listRows).values(batch);
          batch = [];
          await status.reportProgress(jobId, processedRows);
        }
      }
    }

    // Flush remaining
    if (batch.length > 0) {
      await db.insert(listRows).values(batch);
    }
    await status.reportProgress(jobId, processedRows);
    await status.markSucceeded(jobId, listId);

    if (env.DELETE_R2_AFTER_IMPORT === "true") {
      await deleteObject(env.CSV_BUCKET, r2.key);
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
