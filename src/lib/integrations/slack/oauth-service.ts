/**
 * Slack OAuth Service
 * Handles OAuth flow for Slack workspace integration
 */

import { listsDb } from '@/db/lists-drizzle';
import { encrypt } from '@/lib/encryption';

const SLACK_SCOPES = [
  'chat:write',
  'channels:read',
  'users:read',
  'users:read.email',
];

interface SlackOAuthResponse {
  ok: boolean;
  access_token: string;
  token_type: string;
  scope: string;
  bot_user_id: string;
  app_id: string;
  team: {
    id: string;
    name: string;
  };
  authed_user: {
    id: string;
    scope: string;
    access_token: string;
    token_type: string;
  };
  error?: string;
}

interface OAuthStatePayload {
  userId: string;
  timestamp: number;
  nonce: string;
}

export class SlackOAuthService {
  private clientId: string;
  private clientSecret: string;
  private redirectUri: string;

  constructor() {
    const clientId = process.env.SLACK_CLIENT_ID;
    const clientSecret = process.env.SLACK_CLIENT_SECRET;
    const redirectUri = `${process.env.NEXT_PUBLIC_BASE_URL}/api/integrations/slack/callback`;

    if (!clientId || !clientSecret) {
      throw new Error('Slack OAuth credentials not configured');
    }

    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.redirectUri = redirectUri;
  }

  /**
   * Generate OAuth URL for user to authorize Slack access
   */
  generateAuthUrl(userId: string): string {
    const state = this.encodeState(userId);

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      scope: SLACK_SCOPES.join(','),
      state,
    });

    return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
  }

  /**
   * Exchange authorization code for OAuth tokens
   */
  async exchangeCode(code: string): Promise<SlackOAuthResponse> {
    const response = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code,
        redirect_uri: this.redirectUri,
      }),
    });

    const data: SlackOAuthResponse = await response.json();

    if (!data.ok) {
      throw new Error(`Slack OAuth failed: ${data.error || 'Unknown error'}`);
    }

    return data;
  }

  /**
   * Store OAuth connection in database
   */
  async storeConnection(
    userId: string,
    oauthData: SlackOAuthResponse
  ): Promise<string> {
    const { integrationConnections } = await import('@/db/schema');
    
    // Store token data
    const tokenData = JSON.stringify({
      access_token: oauthData.access_token,
      bot_user_id: oauthData.bot_user_id,
      team_id: oauthData.team.id,
      team_name: oauthData.team.name,
      scope: oauthData.scope,
      // Slack tokens don't expire
    });

    const encrypted = encrypt(tokenData);
    const connectionName = `Slack - ${oauthData.team.name}`;

    // Check if connection already exists for this workspace
    const { eq, and } = await import('drizzle-orm');
    const existing = await listsDb
      .select({ id: integrationConnections.id })
      .from(integrationConnections)
      .where(
        and(
          eq(integrationConnections.userId, userId),
          eq(integrationConnections.providerKey, 'slack'),
          eq(integrationConnections.name, connectionName)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      // Update existing connection
      await listsDb
        .update(integrationConnections)
        .set({
          encryptedSecret: encrypted.encryptedData,
          iv: encrypted.iv,
          tag: encrypted.tag,
          updatedAt: new Date(),
        })
        .where(eq(integrationConnections.id, existing[0].id));

      return existing[0].id;
    }

    // Create new connection
    const [connection] = await listsDb
      .insert(integrationConnections)
      .values({
        userId,
        providerKey: 'slack',
        name: connectionName,
        encryptedSecret: encrypted.encryptedData,
        iv: encrypted.iv,
        tag: encrypted.tag,
      })
      .returning({ id: integrationConnections.id });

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
   */
  decodeState(state: string): string {
    try {
      const payload: OAuthStatePayload = JSON.parse(
        Buffer.from(state, 'base64url').toString()
      );

      const TEN_MINUTES_MS = 10 * 60 * 1000;
      if (Date.now() - payload.timestamp > TEN_MINUTES_MS) {
        throw new Error('OAuth state expired');
      }

      if (!payload.userId || !payload.nonce) {
        throw new Error('Invalid OAuth state payload');
      }

      return payload.userId;
    } catch (error) {
      if (error instanceof Error) throw error;
      throw new Error('Failed to decode OAuth state');
    }
  }
}

// Singleton instance
let serviceInstance: SlackOAuthService | null = null;

export function getSlackOAuthService(): SlackOAuthService {
  if (!serviceInstance) {
    serviceInstance = new SlackOAuthService();
  }
  return serviceInstance;
}

export { SLACK_SCOPES };
