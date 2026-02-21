'use server';

/**
 * Server actions for Gmail API interactions
 * Send emails from user's Gmail account
 */

import { google } from 'googleapis';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { getGoogleConnection } from './connection-actions';
import { decrypt } from '@/lib/encryption';

interface SendEmailParams {
  to: string;
  subject: string;
  body: string;
  cc?: string;
  bcc?: string;
}

interface SendEmailResult {
  success: boolean;
  messageId?: string;
  threadId?: string;
  error?: string;
}

/**
 * Get OAuth2 client with valid credentials
 */
async function getAuthenticatedClient(connectionId: string) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    throw new Error('Unauthorized');
  }

  const connection = await getGoogleConnection(connectionId);
  if (!connection) {
    throw new Error('Google connection not found');
  }

  const accessToken = decrypt(
    connection.encryptedAccessToken,
    connection.iv,
    connection.tag
  );
  const refreshToken = decrypt(
    connection.encryptedRefreshToken,
    connection.ivRefresh,
    connection.tagRefresh
  );

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.NEXT_PUBLIC_BASE_URL}/api/integrations/google/callback`
  );

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: connection.tokenExpiresAt?.getTime(),
  });

  return { oauth2Client, email: connection.googleEmail };
}

/**
 * Create a MIME email message
 */
function createMimeMessage(
  from: string,
  to: string,
  subject: string,
  body: string,
  cc?: string,
  bcc?: string
): string {
  const boundary = 'boundary_' + Date.now();
  
  let message = '';
  message += `From: ${from}\r\n`;
  message += `To: ${to}\r\n`;
  if (cc) message += `Cc: ${cc}\r\n`;
  if (bcc) message += `Bcc: ${bcc}\r\n`;
  message += `Subject: ${subject}\r\n`;
  message += `MIME-Version: 1.0\r\n`;
  message += `Content-Type: multipart/alternative; boundary="${boundary}"\r\n`;
  message += `\r\n`;
  
  // Plain text version (strip HTML)
  const plainText = body.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
  message += `--${boundary}\r\n`;
  message += `Content-Type: text/plain; charset="UTF-8"\r\n`;
  message += `\r\n`;
  message += `${plainText}\r\n`;
  
  // HTML version
  message += `--${boundary}\r\n`;
  message += `Content-Type: text/html; charset="UTF-8"\r\n`;
  message += `\r\n`;
  message += `${body}\r\n`;
  
  message += `--${boundary}--`;
  
  return message;
}

/**
 * Encode message for Gmail API (base64url)
 */
function encodeMessage(message: string): string {
  return Buffer.from(message)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Send an email via Gmail API
 */
export async function sendEmail(
  connectionId: string,
  params: SendEmailParams
): Promise<SendEmailResult> {
  try {
    const { oauth2Client, email: fromEmail } = await getAuthenticatedClient(connectionId);
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

    // Create the email message
    const mimeMessage = createMimeMessage(
      fromEmail,
      params.to,
      params.subject,
      params.body,
      params.cc,
      params.bcc
    );

    // Encode for Gmail API
    const encodedMessage = encodeMessage(mimeMessage);

    // Send the email
    const response = await gmail.users.messages.send({
      userId: 'me',
      requestBody: {
        raw: encodedMessage,
      },
    });

    return {
      success: true,
      messageId: response.data.id || undefined,
      threadId: response.data.threadId || undefined,
    };
  } catch (error) {
    console.error('Error sending email via Gmail:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to send email',
    };
  }
}

/**
 * Get user's email address from the connected account
 */
export async function getConnectedEmailAddress(
  connectionId: string
): Promise<{ success: boolean; email?: string; error?: string }> {
  try {
    const { email } = await getAuthenticatedClient(connectionId);
    return { success: true, email };
  } catch (error) {
    console.error('Error getting connected email:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get email',
    };
  }
}
