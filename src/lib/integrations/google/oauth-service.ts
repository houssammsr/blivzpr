/**
 * Google OAuth Service
 * Handles OAuth flow for Google integrations (Slides, Sheets, etc.)
 * Separate from better-auth to allow different Google accounts for integrations
 */

import { OAuth2Client } from 'google-auth-library';
import { listsDb } from '@/db/lists-drizzle';
import { googleOAuthConnections } from '@/db/schema';
import { encrypt } from '@/lib/encryption';
import { eq, and, isNull } from 'drizzle-orm';

// Scopes required for Google integrations (Slides, Sheets, Gmail)
const GOOGLE_INTEGRATION_SCOPES = [
  // Core profile scopes
  'https://www.googleapis.com/auth/userinfo.email', // Get user email
  'https://www.googleapis.com/auth/userinfo.profile', // Get user profile info
  // Drive scope (for file access)
  'https://www.googleapis.com/auth/drive.file', // Access files created by app or opened by user
  // Google Slides
  'https://www.googleapis.com/auth/presentations', // Read/write Google Slides
  // Google Sheets
  'https://www.googleapis.com/auth/spreadsheets', // Read/write Google Sheets
  // Gmail (send only)
  'https://www.googleapis.com/auth/gmail.send', // Send emails
];

// Legacy alias for backwards compatibility
const GOOGLE_SLIDES_SCOPES = GOOGLE_INTEGRATION_SCOPES;

interface GoogleUserInfo {
  id: string;
  email: string;
  name?: string;
  picture?: string;
}

interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  expiry_date?: number;
  scope?: string;
}

interface OAuthStatePayload {
  userId: string;
  timestamp: number;
  nonce: string;
}

export class GoogleOAuthService {
  private oauth2Client: OAuth2Client;

  constructor() {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = `${process.env.NEXT_PUBLIC_BASE_URL}/api/integrations/google/callback`;

    if (!clientId || !clientSecret) {
      throw new Error('Google OAuth credentials not configured');
    }

    this.oauth2Client = new OAuth2Client(clientId, clientSecret, redirectUri);
  }

  /**
   * Generate OAuth URL for user to authorize Google account access
   */
  generateAuthUrl(userId: string): string {
    const state = this.encodeState(userId);

    const authUrl = this.oauth2Client.generateAuthUrl({
      access_type: 'offline', // Required to get refresh token
      scope: GOOGLE_INTEGRATION_SCOPES,
      prompt: 'consent', // Force consent screen to ensure we get refresh token
      state,
      include_granted_scopes: true,
    });

    return authUrl;
  }

  /**
   * Exchange authorization code for OAuth tokens
   */
  async exchangeCode(code: string): Promise<OAuthTokens> {
    const { tokens } = await this.oauth2Client.getToken(code);

    if (!tokens.access_token) {
      throw new Error('No access token received from Google');
    }

    return {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || undefined,
      expiry_date: tokens.expiry_date || undefined,
      scope: tokens.scope || undefined,
    };
  }

  /**
   * Fetch user info from Google using access token
   */
  async getUserInfo(accessToken: string): Promise<GoogleUserInfo> {
    const response = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to fetch Google user info: ${response.statusText}`);
    }

    const data = await response.json();

    return {
      id: data.id,
      email: data.email,
      name: data.name,
      picture: data.picture,
    };
  }

  /**
   * Store OAuth connection in database with encrypted tokens
   * Upserts to handle reconnections to same Google account
   */
  async storeConnection(
    userId: string,
    tokens: OAuthTokens,
    userInfo: GoogleUserInfo
  ): Promise<string> {
    if (!tokens.refresh_token) {
      throw new Error('No refresh token received. User may need to revoke app access and try again.');
    }

    // Encrypt tokens separately (each gets its own IV/tag for security)
    const encryptedAccess = encrypt(tokens.access_token);
    const encryptedRefresh = encrypt(tokens.refresh_token);

    const tokenExpiresAt = tokens.expiry_date
      ? new Date(tokens.expiry_date)
      : null;

    const scopes = tokens.scope || GOOGLE_INTEGRATION_SCOPES.join(' ');

    // Check if connection already exists
    const existing = await listsDb
      .select({ id: googleOAuthConnections.id })
      .from(googleOAuthConnections)
      .where(
        and(
          eq(googleOAuthConnections.userId, userId),
          eq(googleOAuthConnections.googleAccountId, userInfo.id)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      // Update existing connection
      await listsDb
        .update(googleOAuthConnections)
        .set({
          googleEmail: userInfo.email,
          googleName: userInfo.name || null,
          encryptedAccessToken: encryptedAccess.encryptedData,
          iv: encryptedAccess.iv,
          tag: encryptedAccess.tag,
          encryptedRefreshToken: encryptedRefresh.encryptedData,
          ivRefresh: encryptedRefresh.iv,
          tagRefresh: encryptedRefresh.tag,
          tokenExpiresAt,
          scopes,
          updatedAt: new Date(),
          revokedAt: null, // Clear revocation if reconnecting
        })
        .where(eq(googleOAuthConnections.id, existing[0].id));

      return existing[0].id;
    }

    // Create new connection
    const [connection] = await listsDb
      .insert(googleOAuthConnections)
      .values({
        userId,
        googleAccountId: userInfo.id,
        googleEmail: userInfo.email,
        googleName: userInfo.name || null,
        encryptedAccessToken: encryptedAccess.encryptedData,
        iv: encryptedAccess.iv,
        tag: encryptedAccess.tag,
        encryptedRefreshToken: encryptedRefresh.encryptedData,
        ivRefresh: encryptedRefresh.iv,
        tagRefresh: encryptedRefresh.tag,
        tokenExpiresAt,
        scopes,
      })
      .returning({ id: googleOAuthConnections.id });

    return connection.id;
  }

  /**
   * Encode state parameter for CSRF protection
   */
  private encodeState(userId: string): string {
    const payload: OAuthStatePayload = {
      userId,
      timestamp: Date.now(),
      nonce: crypto.randomUUID(),
    };

    return Buffer.from(JSON.stringify(payload)).toString('base64url');
  }

  /**
   * Decode and validate state parameter
   * Returns userId if valid, throws if invalid or expired
   */
  decodeState(state: string): string {
    try {
      const payload: OAuthStatePayload = JSON.parse(
        Buffer.from(state, 'base64url').toString()
      );

      // Check timestamp - 10 minute expiry for CSRF protection
      const TEN_MINUTES_MS = 10 * 60 * 1000;
      if (Date.now() - payload.timestamp > TEN_MINUTES_MS) {
        throw new Error('OAuth state expired');
      }

      if (!payload.userId || !payload.nonce) {
        throw new Error('Invalid OAuth state payload');
      }

      return payload.userId;
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error('Failed to decode OAuth state');
    }
  }
}

// Singleton instance for reuse
let oauthServiceInstance: GoogleOAuthService | null = null;

export function getGoogleOAuthService(): GoogleOAuthService {
  if (!oauthServiceInstance) {
    oauthServiceInstance = new GoogleOAuthService();
  }
  return oauthServiceInstance;
}
