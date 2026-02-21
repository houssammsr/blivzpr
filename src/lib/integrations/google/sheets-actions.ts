'use server';

/**
 * Server actions for Google Sheets API interactions
 * Export data to sheets, read from sheets, sync operations
 */

import { google } from 'googleapis';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { getGoogleConnection } from './connection-actions';
import { decrypt } from '@/lib/encryption';

interface GoogleSpreadsheet {
  id: string;
  name: string;
  modifiedTime: string;
}

interface SheetInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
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

  return oauth2Client;
}

/**
 * List Google Sheets from user's Drive
 */
export async function listGoogleSpreadsheets(
  connectionId: string
): Promise<{ success: boolean; spreadsheets?: GoogleSpreadsheet[]; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const drive = google.drive({ version: 'v3', auth: authClient });

    const response = await drive.files.list({
      q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
      fields: 'files(id, name, modifiedTime)',
      orderBy: 'modifiedTime desc',
      pageSize: 100,
    });

    const spreadsheets: GoogleSpreadsheet[] =
      response.data.files?.map((file) => ({
        id: file.id!,
        name: file.name!,
        modifiedTime: file.modifiedTime!,
      })) || [];

    return { success: true, spreadsheets };
  } catch (error) {
    console.error('Error listing Google spreadsheets:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to list spreadsheets',
    };
  }
}

/**
 * Get sheets (tabs) within a spreadsheet
 */
export async function getSpreadsheetSheets(
  connectionId: string,
  spreadsheetId: string
): Promise<{ success: boolean; sheets?: SheetInfo[]; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const sheets = google.sheets({ version: 'v4', auth: authClient });

    const response = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'sheets.properties',
    });

    const sheetInfos: SheetInfo[] =
      response.data.sheets?.map((sheet) => ({
        sheetId: sheet.properties?.sheetId || 0,
        title: sheet.properties?.title || 'Sheet',
        rowCount: sheet.properties?.gridProperties?.rowCount || 0,
        columnCount: sheet.properties?.gridProperties?.columnCount || 0,
      })) || [];

    return { success: true, sheets: sheetInfos };
  } catch (error) {
    console.error('Error getting spreadsheet sheets:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get sheets',
    };
  }
}

/**
 * Read data from a sheet
 */
export async function readSheetData(
  connectionId: string,
  spreadsheetId: string,
  range: string
): Promise<{ success: boolean; values?: string[][]; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const sheets = google.sheets({ version: 'v4', auth: authClient });

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
    });

    return {
      success: true,
      values: (response.data.values as string[][]) || [],
    };
  } catch (error) {
    console.error('Error reading sheet data:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to read data',
    };
  }
}

/**
 * Write data to a sheet (append rows)
 */
export async function appendToSheet(
  connectionId: string,
  spreadsheetId: string,
  range: string,
  values: string[][]
): Promise<{ success: boolean; updatedRows?: number; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const sheets = google.sheets({ version: 'v4', auth: authClient });

    const response = await sheets.spreadsheets.values.append({
      spreadsheetId,
      range,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: {
        values,
      },
    });

    return {
      success: true,
      updatedRows: response.data.updates?.updatedRows || 0,
    };
  } catch (error) {
    console.error('Error appending to sheet:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to append data',
    };
  }
}

/**
 * Update specific cells in a sheet
 */
export async function updateSheetCells(
  connectionId: string,
  spreadsheetId: string,
  range: string,
  values: string[][]
): Promise<{ success: boolean; updatedCells?: number; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const sheets = google.sheets({ version: 'v4', auth: authClient });

    const response = await sheets.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values,
      },
    });

    return {
      success: true,
      updatedCells: response.data.updatedCells || 0,
    };
  } catch (error) {
    console.error('Error updating sheet cells:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to update cells',
    };
  }
}

/**
 * Create a new spreadsheet
 */
export async function createSpreadsheet(
  connectionId: string,
  title: string,
  sheetTitles?: string[]
): Promise<{ success: boolean; spreadsheetId?: string; spreadsheetUrl?: string; error?: string }> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const sheets = google.sheets({ version: 'v4', auth: authClient });

    const requestBody: {
      properties: { title: string };
      sheets?: { properties: { title: string } }[];
    } = {
      properties: { title },
    };

    if (sheetTitles && sheetTitles.length > 0) {
      requestBody.sheets = sheetTitles.map((sheetTitle) => ({
        properties: { title: sheetTitle },
      }));
    }

    const response = await sheets.spreadsheets.create({
      requestBody,
    });

    return {
      success: true,
      spreadsheetId: response.data.spreadsheetId || undefined,
      spreadsheetUrl: response.data.spreadsheetUrl || undefined,
    };
  } catch (error) {
    console.error('Error creating spreadsheet:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create spreadsheet',
    };
  }
}

/**
 * Lookup a value in a sheet (search for a row by key column)
 * Returns the row data if found
 */
export async function lookupInSheet(
  connectionId: string,
  spreadsheetId: string,
  sheetName: string,
  searchColumn: string,
  searchValue: string
): Promise<{ 
  success: boolean; 
  found: boolean;
  rowIndex?: number;
  rowData?: Record<string, string>; 
  error?: string 
}> {
  try {
    const authClient = await getAuthenticatedClient(connectionId);
    const sheets = google.sheets({ version: 'v4', auth: authClient });

    // Get all data from the sheet
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: sheetName,
    });

    const values = response.data.values as string[][] || [];
    
    if (values.length === 0) {
      return { success: true, found: false };
    }

    // First row is headers
    const headers = values[0];
    const searchColIndex = headers.findIndex(
      (h) => h.toLowerCase() === searchColumn.toLowerCase()
    );

    if (searchColIndex === -1) {
      return { 
        success: false, 
        found: false,
        error: `Column "${searchColumn}" not found in sheet` 
      };
    }

    // Search for the value
    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      if (row[searchColIndex]?.toLowerCase() === searchValue.toLowerCase()) {
        // Found! Build row data object
        const rowData: Record<string, string> = {};
        headers.forEach((header, idx) => {
          rowData[header] = row[idx] || '';
        });

        return {
          success: true,
          found: true,
          rowIndex: i + 1, // 1-indexed for Sheets
          rowData,
        };
      }
    }

    return { success: true, found: false };
  } catch (error) {
    console.error('Error looking up in sheet:', error);
    return {
      success: false,
      found: false,
      error: error instanceof Error ? error.message : 'Failed to lookup',
    };
  }
}
