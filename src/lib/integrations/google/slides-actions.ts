'use server';

/**
 * Server actions for Google Slides API interactions
 * List templates, extract placeholders, list folders
 */

import { google } from 'googleapis';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { getGoogleConnection } from './connection-actions';
import { decrypt } from '@/lib/encryption';

interface GooglePresentation {
  id: string;
  name: string;
  thumbnailUrl?: string;
  modifiedTime: string;
}

interface GoogleFolder {
  id: string;
  name: string;
}

interface PlaceholderInfo {
  placeholder: string;
  originalText: string;
  slideIndex: number;
  elementType: string;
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

  // Get connection from database
  const connection = await getGoogleConnection(connectionId);
  if (!connection) {
    throw new Error('Google connection not found');
  }

  // Decrypt tokens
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

  // Create OAuth2 client
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.NEXT_PUBLIC_BASE_URL}/api/integrations/google/callback`
  );

  // Set credentials
  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: connection.tokenExpiresAt?.getTime(),
  });

  return oauth2Client;
}

/**
 * List Google Slides presentations (templates) from user's Drive
 */
export async function listGooglePresentations(
  connectionId: string
): Promise<{ success: boolean; presentations?: GooglePresentation[]; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const drive = google.drive({ version: 'v3', auth: authClient });

    // Search for Google Slides files
    const response = await drive.files.list({
      q: "mimeType='application/vnd.google-apps.presentation' and trashed=false",
      fields: 'files(id, name, thumbnailLink, modifiedTime)',
      orderBy: 'modifiedTime desc',
      pageSize: 100,
    });

    const presentations: GooglePresentation[] =
      response.data.files?.map((file) => ({
        id: file.id!,
        name: file.name!,
        thumbnailUrl: file.thumbnailLink || undefined,
        modifiedTime: file.modifiedTime!,
      })) || [];

    return { success: true, presentations };
  } catch (error) {
    console.error('Error listing Google presentations:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to list presentations',
    };
  }
}

/**
 * List Google Drive folders
 */
export async function listGoogleFolders(
  connectionId: string
): Promise<{ success: boolean; folders?: GoogleFolder[]; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const drive = google.drive({ version: 'v3', auth: authClient });

    // Search for folders
    const response = await drive.files.list({
      q: "mimeType='application/vnd.google-apps.folder' and trashed=false",
      fields: 'files(id, name)',
      orderBy: 'name',
      pageSize: 100,
    });

    const folders: GoogleFolder[] =
      response.data.files?.map((file) => ({
        id: file.id!,
        name: file.name!,
      })) || [];

    // Add "My Drive" as the root folder option
    folders.unshift({
      id: 'root',
      name: 'My Drive',
    });

    return { success: true, folders };
  } catch (error) {
    console.error('Error listing Google folders:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to list folders',
    };
  }
}

/**
 * Extract placeholders from a Google Slides template
 * Looks for text containing {{placeholder}} syntax
 */
export async function extractPlaceholders(
  connectionId: string,
  presentationId: string
): Promise<{ success: boolean; placeholders?: PlaceholderInfo[]; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const slides = google.slides({ version: 'v1', auth: authClient });

    // Get presentation content
    const response = await slides.presentations.get({
      presentationId,
    });

    const presentation = response.data;
    const placeholders: PlaceholderInfo[] = [];
    const placeholderSet = new Set<string>();

    // Regex to match {{placeholder}} syntax
    const placeholderRegex = /\{\{([^}]+)\}\}/g;

    // Iterate through slides
    presentation.slides?.forEach((slide, slideIndex) => {
      // Check all page elements
      slide.pageElements?.forEach((element) => {
        // Check shape text
        if (element.shape?.text?.textElements) {
          element.shape.text.textElements.forEach((textElement) => {
            const text = textElement.textRun?.content || '';
            let match;
            while ((match = placeholderRegex.exec(text)) !== null) {
              const placeholder = match[1].trim();
              const fullMatch = match[0];

              if (!placeholderSet.has(placeholder)) {
                placeholderSet.add(placeholder);
                placeholders.push({
                  placeholder,
                  originalText: fullMatch,
                  slideIndex,
                  elementType: 'SHAPE',
                });
              }
            }
          });
        }

        // Check table cells
        if (element.table?.tableRows) {
          element.table.tableRows.forEach((row) => {
            row.tableCells?.forEach((cell) => {
              cell.text?.textElements?.forEach((textElement) => {
                const text = textElement.textRun?.content || '';
                let match;
                while ((match = placeholderRegex.exec(text)) !== null) {
                  const placeholder = match[1].trim();
                  const fullMatch = match[0];

                  if (!placeholderSet.has(placeholder)) {
                    placeholderSet.add(placeholder);
                    placeholders.push({
                      placeholder,
                      originalText: fullMatch,
                      slideIndex,
                      elementType: 'TABLE',
                    });
                  }
                }
              });
            });
          });
        }
      });
    });

    return { success: true, placeholders };
  } catch (error) {
    console.error('Error extracting placeholders:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to extract placeholders',
    };
  }
}

/**
 * Get presentation details (name, slide count, etc.)
 */
export async function getPresentationInfo(
  connectionId: string,
  presentationId: string
): Promise<{
  success: boolean;
  info?: { name: string; slideCount: number; url: string };
  error?: string;
}> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const slides = google.slides({ version: 'v1', auth: authClient });

    const response = await slides.presentations.get({
      presentationId,
    });

    const presentation = response.data;

    return {
      success: true,
      info: {
        name: presentation.title || 'Untitled',
        slideCount: presentation.slides?.length || 0,
        url: `https://docs.google.com/presentation/d/${presentationId}`,
      },
    };
  } catch (error) {
    console.error('Error getting presentation info:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get presentation info',
    };
  }
}
