/**
 * HubSpot OAuth Service
 * Handles OAuth flow for HubSpot CRM integration
 */

import { listsDb } from '@/db/lists-drizzle';
import { encrypt } from '@/lib/encryption';

const HUBSPOT_SCOPES = [
  'crm.objects.contacts.read',
  'crm.objects.contacts.write',
  'crm.objects.companies.read',
  'crm.objects.companies.write',
  'crm.objects.deals.read',
];

interface HubSpotTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

interface HubSpotTokenInfo {
  app_id: number;
  hub_id: number;
  user: string;
  user_id: number;
  hub_domain: string;
  scopes: string[];
}

interface OAuthStatePayload {
  userId: string;
  timestamp: number;
  nonce: string;
}

// We'll store HubSpot connections in the same google_oauth_connections table
// but with a different pattern, OR we can create a generic oauth_connections table
// For now, let's create a hubspot-specific table approach using a generic pattern

export class HubSpotOAuthService {
  private clientId: string;
  private clientSecret: string;
  private redirectUri: string;

  constructor() {
    const clientId = process.env.HUBSPOT_CLIENT_ID;
    const clientSecret = process.env.HUBSPOT_CLIENT_SECRET;
    const redirectUri = `${process.env.NEXT_PUBLIC_BASE_URL}/api/integrations/hubspot/callback`;

    if (!clientId || !clientSecret) {
      throw new Error('HubSpot OAuth credentials not configured');
    }

    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.redirectUri = redirectUri;
  }

  /**
   * Generate OAuth URL for user to authorize HubSpot access
   */
  generateAuthUrl(userId: string): string {
    const state = this.encodeState(userId);

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      scope: HUBSPOT_SCOPES.join(' '),
      state,
    });

    return `https://app.hubspot.com/oauth/authorize?${params.toString()}`;
  }

  /**
   * Exchange authorization code for OAuth tokens
   */
  async exchangeCode(code: string): Promise<HubSpotTokens> {
    const response = await fetch('https://api.hubapi.com/oauth/v1/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUri,
        code,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`HubSpot token exchange failed: ${error}`);
    }

    return response.json();
  }

  /**
   * Get token info (portal/user details)
   */
  async getTokenInfo(accessToken: string): Promise<HubSpotTokenInfo> {
    const response = await fetch(
      `https://api.hubapi.com/oauth/v1/access-tokens/${accessToken}`,
    );

    if (!response.ok) {
      throw new Error(`Failed to get HubSpot token info: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Store OAuth connection in database
   * Using integrationConnections table with provider='hubspot'
   */
  async storeConnection(
    userId: string,
    tokens: HubSpotTokens,
    tokenInfo: HubSpotTokenInfo
  ): Promise<string> {
    const { integrationConnections } = await import('@/db/schema');
    
    // For HubSpot, we'll store both tokens as a JSON object
    const tokenData = JSON.stringify({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Date.now() + tokens.expires_in * 1000,
      hub_id: tokenInfo.hub_id,
      hub_domain: tokenInfo.hub_domain,
      user: tokenInfo.user,
    });

    const encrypted = encrypt(tokenData);
    
    const connectionName = `HubSpot - ${tokenInfo.hub_domain}`;

    // Check if connection already exists for this hub
    const { eq, and } = await import('drizzle-orm');
    const existing = await listsDb
      .select({ id: integrationConnections.id })
      .from(integrationConnections)
      .where(
        and(
          eq(integrationConnections.userId, userId),
          eq(integrationConnections.providerKey, 'hubspot'),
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
        providerKey: 'hubspot',
        name: connectionName,
        encryptedSecret: encrypted.encryptedData,
        iv: encrypted.iv,
        tag: encrypted.tag,
      })
      .returning({ id: integrationConnections.id });

    return connection.id;
  }

  /**
   * Refresh an expired access token
   */
  async refreshToken(refreshToken: string): Promise<HubSpotTokens> {
    const response = await fetch('https://api.hubapi.com/oauth/v1/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refreshToken,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`HubSpot token refresh failed: ${error}`);
    }

    return response.json();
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
let serviceInstance: HubSpotOAuthService | null = null;

export function getHubSpotOAuthService(): HubSpotOAuthService {
  if (!serviceInstance) {
    serviceInstance = new HubSpotOAuthService();
  }
  return serviceInstance;
}

export { HUBSPOT_SCOPES };
