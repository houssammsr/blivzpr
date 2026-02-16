import { parse } from "csv-parse/browser/esm";
import { eq } from "drizzle-orm";
import { getDb, type DbTransaction } from "./db/drizzle";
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
} from "./types";

/**
 * Process a CSV import job
 */
export async function processImport(
  message: WorkerMessage,
  env: Bindings
): Promise<void> {
  const { jobId, listName, firstRowIsHeader, columns, r2, userId } = message;

  // Create per-request services from env bindings
  const db = getDb(env.DATABASE_URL);
  const status = createStatusClient(
    env.UPSTASH_REDIS_REST_URL,
    env.UPSTASH_REDIS_REST_TOKEN
  );

  console.log(`Starting CSV import job ${jobId}`, {
    listName,
    firstRowIsHeader,
    columnsCount: columns.length,
    r2Key: r2.key,
    userId,
  });

  try {
    await status.markRunning(jobId);

    // Get CSV stream from R2 via native binding
    const { body: csvBody, size } = await getObjectStream(
      env.CSV_BUCKET,
      r2.key,
      MAX_FILE_SIZE
    );

    console.log(`Processing CSV file: ${r2.key}`, {
      size: `${(size / 1024 / 1024).toFixed(2)}MB`,
      maxAllowed: `${(MAX_FILE_SIZE / 1024 / 1024).toFixed(0)}MB`,
    });

    // Process CSV in transaction
    let thisWorkerProcessedRows = false;
    const result = await db.transaction(async (tx) => {
      // Atomic insert with conflict handling for idempotency
      let newList;
      try {
        [newList] = await tx
          .insert(lists)
          .values({ userId, name: listName, jobId })
          .returning({ id: lists.id });
      } catch (error: any) {
        // Handle unique constraint violation on jobId
        if (error.code === "23505") {
          const existingList = await tx
            .select({ id: lists.id })
            .from(lists)
            .where(eq(lists.jobId, jobId))
            .limit(1);

          if (existingList.length > 0) {
            console.log(
              `Job ${jobId} already processed, list exists: ${existingList[0].id}`
            );
            return { listId: existingList[0].id, isDuplicate: true };
          }
        }
        throw error;
      }

      console.log(`Created list ${newList.id} for job ${jobId}`);

      // Insert column definitions
      const columnData = columns.map((col) => ({
        listId: newList.id,
        name: col.name,
        key: col.key,
        type: col.type,
        order: col.order,
      }));

      await tx.insert(listColumns).values(columnData);
      console.log(
        `Inserted ${columns.length} column definitions for list ${newList.id}`
      );

      // Process CSV rows
      await processCsvRows(
        csvBody,
        newList.id,
        columns,
        firstRowIsHeader,
        jobId,
        tx,
        status
      );

      thisWorkerProcessedRows = true;
      return { listId: newList.id, isDuplicate: false };
    });

    if (thisWorkerProcessedRows) {
      await status.markSucceeded(jobId, result.listId);
    } else {
      console.log(
        `Job ${jobId} was duplicate - not marking as succeeded (other worker may still be processing)`
      );
    }

    // Optional: Clean up R2 object
    if (env.DELETE_R2_AFTER_IMPORT === "true") {
      await deleteObject(env.CSV_BUCKET, r2.key);
    }

    console.log(
      `Successfully completed CSV import job ${jobId}, created list ${result.listId}`
    );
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
 * Handles type coercion for jsonb columns and empty row detection.
 */
function buildRowData(
  record: Record<string, string>,
  columnMap: Map<string, Column>
): Record<string, any> | null {
  // Skip completely empty rows
  const hasData = Object.values(record).some(
    (value) => value != null && String(value).trim() !== ""
  );
  if (!hasData) return null;

  const dataObj: Record<string, any> = {};

  for (const [columnName, rawValue] of Object.entries(record)) {
    const column = columnMap.get(columnName);
    if (!column) continue; // Skip unknown columns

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

/**
 * Process CSV rows using csv-parse/browser/esm with Web ReadableStream.
 * Uses write()/drain backpressure pattern to feed R2 stream chunks to the parser.
 */
async function processCsvRows(
  body: ReadableStream,
  listId: string,
  columns: Column[],
  firstRowIsHeader: boolean,
  jobId: string,
  tx: DbTransaction,
  status: StatusClient
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const columnMap = new Map(columns.map((col) => [col.name, col]));

  let processedRows = 0;
  let batch: Array<{ listId: string; data: Record<string, any> }> = [];

  // Configure csv-parse with canonical column headers
  const parser = parse({
    columns: columns.map((col) => col.name),
    trim: true,
    skip_empty_lines: true,
    from_line: firstRowIsHeader ? 2 : 1,
  });

  // Set up record consumption via the readable event
  const processing = new Promise<void>((resolve, reject) => {
    parser.on("readable", async function () {
      try {
        let record: Record<string, string> | null;
        while ((record = parser.read()) !== null) {
          const dataObj = buildRowData(record, columnMap);
          if (!dataObj) continue;

          batch.push({ listId, data: dataObj });
          processedRows++;

          if (batch.length >= INSERT_BATCH_SIZE) {
            await insertBatch(tx, batch);
            batch = [];
          }

          if (processedRows % PROGRESS_REPORT_INTERVAL === 0) {
            await status.reportProgress(jobId, processedRows);
          }
        }
      } catch (err) {
        parser.destroy(err instanceof Error ? err : new Error(String(err)));
      }
    });

    parser.on("error", (err) => {
      reject(new Error(`CSV parsing error: ${err.message}`));
    });

    parser.on("end", async () => {
      try {
        if (batch.length > 0) {
          await insertBatch(tx, batch);
        }
        await status.reportProgress(jobId, processedRows);
        console.log(`Processed ${processedRows} rows for list ${listId}`);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  });

  // Feed R2 stream chunks to the parser with backpressure
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      if (!parser.write(chunk)) {
        // Backpressure: wait for the parser's internal buffer to drain
        await new Promise<void>((resolve) => parser.once("drain", resolve));
      }
    }
    // Flush any remaining bytes from the decoder
    const remaining = decoder.decode();
    if (remaining) {
      parser.write(remaining);
    }
    parser.end();
  } catch (err) {
    parser.destroy(err instanceof Error ? err : new Error(String(err)));
  }

  return processing;
}

/**
 * Insert a batch of rows into the database
 */
async function insertBatch(
  tx: DbTransaction,
  batch: Array<{ listId: string; data: Record<string, any> }>
): Promise<void> {
  if (batch.length === 0) return;

  try {
    await tx.insert(listRows).values(batch);
    console.log(`Inserted batch of ${batch.length} rows`);
  } catch (error) {
    console.error(`Failed to insert batch of ${batch.length} rows:`, error);
    throw error;
  }
}
