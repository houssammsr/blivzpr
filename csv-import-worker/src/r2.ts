import { MAX_FILE_SIZE } from "./types";

/**
 * Get a ReadableStream for a CSV file from R2 via native binding
 */
export async function getObjectStream(
  bucket: R2Bucket,
  key: string,
  maxFileSize: number = MAX_FILE_SIZE
): Promise<{ body: ReadableStream; size: number }> {
  const object = await bucket.get(key);

  if (!object) {
    throw new Error(`Object not found: ${key}`);
  }

  if (object.size > maxFileSize) {
    throw new Error(
      `File too large: ${object.size} bytes exceeds limit of ${maxFileSize} bytes`
    );
  }

  console.log(`Successfully opened stream for ${key}`, {
    size: object.size,
    etag: object.etag,
    uploaded: object.uploaded,
  });

  return { body: object.body, size: object.size };
}

/**
 * Delete an object from R2 (cleanup after import)
 */
export async function deleteObject(
  bucket: R2Bucket,
  key: string
): Promise<void> {
  try {
    await bucket.delete(key);
    console.log(`Successfully deleted object: ${key}`);
  } catch (error) {
    console.error(`Failed to delete object from R2: ${key}`, error);
    // Don't throw - cleanup failure shouldn't fail the job
  }
}
