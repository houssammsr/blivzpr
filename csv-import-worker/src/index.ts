import { Hono } from "hono";
import { Receiver } from "@upstash/qstash";
import { WorkerMessageSchema, type Bindings } from "./types";
import { processImport } from "./worker";

const app = new Hono<{ Bindings: Bindings }>();

// Health check endpoint
app.get("/health", (c) => {
  return c.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    service: "csv-import-worker",
  });
});

// QStash webhook endpoint
app.post("/qstash/import", async (c) => {
  const receiver = new Receiver({
    currentSigningKey: c.env.QSTASH_CURRENT_SIGNING_KEY,
    nextSigningKey: c.env.QSTASH_NEXT_SIGNING_KEY,
  });

  // Get raw body for signature verification (must use raw string, not parsed JSON)
  const body = await c.req.text();

  const signature = c.req.header("upstash-signature");
  if (!signature) {
    console.error("Missing QStash signature header");
    return c.json({ error: "Missing signature" }, 401);
  }

  // Verify QStash signature
  try {
    const isValid = await receiver.verify({ signature, body });
    if (!isValid) {
      console.error("Invalid QStash signature");
      return c.json({ error: "Invalid signature" }, 401);
    }
  } catch (verifyError) {
    console.error("QStash signature verification failed:", verifyError);
    return c.json({ error: "Signature verification failed" }, 401);
  }

  // Parse and validate message
  let message;
  try {
    const parsed = JSON.parse(body);
    message = WorkerMessageSchema.parse(parsed);
  } catch (parseError) {
    console.error("Invalid message payload:", parseError);
    return c.json(
      {
        error: "Invalid payload",
        details:
          parseError instanceof Error
            ? parseError.message
            : "Unknown parsing error",
      },
      400
    );
  }

  console.log(`Received CSV import job: ${message.jobId}`, {
    listName: message.listName,
    userId: message.userId,
    columnsCount: message.columns.length,
    r2Key: message.r2.key,
  });

  // Process in background after responding
  c.executionCtx.waitUntil(
    processImport(message, c.env).catch((error) => {
      console.error(
        `Async processing failed for job ${message.jobId}:`,
        error
      );
    })
  );

  return c.json({
    message: "Job received and queued for processing",
    jobId: message.jobId,
  });
});

export default app;
