import { NextRequest, NextResponse } from 'next/server';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';

// R2 Configuration
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME;

if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET_NAME) {
  throw new Error('Missing R2 configuration environment variables');
}

// Create R2 client (S3-compatible)
const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true, // R2 requires path-style URLs, not virtual-hosted
});

interface PresignRequest {
  filename: string;
  contentType: string;
  size: number;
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
    const body: PresignRequest = await request.json();
    const { filename, contentType, size } = body;

    // Validate request
    if (!filename || !contentType || !size) {
      return NextResponse.json(
        { error: 'Missing required fields: filename, contentType, size' },
        { status: 400 },
      );
    }

    // Validate file type
    if (contentType !== 'text/csv') {
      return NextResponse.json({ error: 'Only CSV files are allowed' }, { status: 400 });
    }

    // Validate file size (max 200MB)
    const MAX_FILE_SIZE = 200 * 1024 * 1024; // 200MB
    if (size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File size exceeds maximum allowed size (200MB)' },
        { status: 400 },
      );
    }

    // Generate unique key for the file
    const timestamp = Date.now();
    const randomSuffix = Math.random().toString(36).substring(2);
    const sanitizedFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
    const key = `csv-imports/${session.user.id}/${timestamp}_${randomSuffix}_${sanitizedFilename}`;

    // Create presigned URL for PUT operation
    const command = new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
      Metadata: {
        'uploaded-by': session.user.id,
        'original-filename': filename,
        'upload-timestamp': timestamp.toString(),
      },
    });

    // Generate presigned URL with 10 minutes expiration
    const uploadUrl = await getSignedUrl(r2Client, command, {
      expiresIn: 600, // 10 minutes
    });

    return NextResponse.json({
      uploadUrl,
      key,
      bucket: R2_BUCKET_NAME,
      expiresIn: 600,
    });
  } catch (error) {
    console.error('Error generating presigned URL:', error);

    return NextResponse.json({ error: 'Failed to generate upload URL' }, { status: 500 });
  }
}

// Export route segment config for Edge Runtime
export const runtime = 'nodejs';
