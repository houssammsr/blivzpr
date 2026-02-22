# Adding OAuth Integrations

This guide walks you through adding a new OAuth-based integration. OAuth integrations let users connect their own accounts (HubSpot, Salesforce, Google Sheets, etc.) to pull data FROM or push data TO their systems.

> **Looking for API key integrations?** See [add-integrations.mkd](add-integrations.mkd)

## Already Implemented

These OAuth integrations are already built and can be used as references:

| Provider | Frontend | Backend | Uses |
|----------|----------|---------|------|
| **Google** (Slides, Sheets, Gmail) | `src/lib/integrations/google/` | `lambdas/integration-worker/services/google_*` | `googleOAuthConnections` table |
| **HubSpot** | `src/lib/integrations/hubspot/` | `lambdas/integration-worker/services/hubspot_*` | `integrationConnections` table |
| **Slack** | `src/lib/integrations/slack/` | `lambdas/integration-worker/services/slack_*` | `integrationConnections` table |

**Copy these patterns for new OAuth integrations.**

---

## Overview

OAuth integrations differ from API key integrations:

| Aspect | API Key Integration | OAuth Integration |
|--------|---------------------|-------------------|
| **Auth** | User provides API key | User clicks "Connect" → OAuth popup |
| **Direction** | Pull from 3rd party database | Pull/push from user's own account |
| **Tokens** | Single key, never expires | Access + refresh tokens, auto-refresh |
| **Example** | Prospeo (find emails) | HubSpot (sync CRM contacts) |

---

## Architecture

OAuth integrations require components in multiple layers:

```
Frontend (Next.js)
├── registry.ts                        # Integration definition
├── components/integrations/{provider}/
│   ├── {provider}-oauth-button.tsx    # "Connect" button
│   └── {provider}-connection-select.tsx
├── lib/integrations/{provider}/
│   ├── oauth-service.ts               # OAuth flow logic
│   └── connection-actions.ts          # DB operations
└── app/api/integrations/{provider}/
    ├── auth/route.ts                  # Start OAuth flow
    └── callback/route.ts              # Handle callback

Backend (AWS Lambda)
└── lambdas/integration-worker/services/
    ├── {provider}_oauth_service.py    # Token management
    └── {provider}_service.py          # API calls
```

---

## Step 1: Research the Provider OAuth

Before coding, gather these details:

### Required Information
- **OAuth Authorization URL** (e.g., `https://app.hubspot.com/oauth/authorize`)
- **Token Exchange URL** (e.g., `https://api.hubapi.com/oauth/v1/token`)
- **Required Scopes** (e.g., `crm.objects.contacts.read`, `crm.objects.contacts.write`)
- **API Endpoints** for the actions you want to support
- **Token Expiry** and refresh mechanism

### Example: HubSpot Research
```
Auth URL: https://app.hubspot.com/oauth/authorize
Token URL: https://api.hubapi.com/oauth/v1/token
Scopes: crm.objects.contacts.read, crm.objects.contacts.write
API Base: https://api.hubapi.com/crm/v3/objects/
Token Expiry: 6 hours (refresh token doesn't expire)
```

---

## Step 2: Add Environment Variables

Add to `.env.example` and your `.env`:

```bash
# HubSpot OAuth (for HubSpot integration)
HUBSPOT_CLIENT_ID=your_client_id
HUBSPOT_CLIENT_SECRET=your_client_secret
```

---

## Step 3: Database Schema (No Migration Needed)

We already have tables for OAuth connections:

### Option A: Google Services → `googleOAuthConnections` table

For Google (Slides, Sheets, Gmail), use the existing `googleOAuthConnections` table.
This table stores separate access/refresh tokens with individual encryption.

### Option B: Other Providers → `integrationConnections` table (Recommended)

For HubSpot, Slack, Salesforce, etc., reuse the existing `integrationConnections` table:

```typescript
// Already exists in src/db/lists-schema.ts
export const integrationConnections = pgTable('integration_connections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  providerKey: text('provider_key').notNull(),  // 'hubspot' | 'slack' | etc.
  name: text('name').notNull(),                  // "HubSpot - mycompany.com"
  encryptedSecret: text('encrypted_secret'),     // Encrypted JSON with tokens
  iv: text('iv'),
  tag: text('tag'),
  createdAt: timestamp('created_at'),
  updatedAt: timestamp('updated_at'),
});
```

**Token storage pattern:** Store all token data as encrypted JSON:
```typescript
const tokenData = JSON.stringify({
  access_token: tokens.access_token,
  refresh_token: tokens.refresh_token,
  expires_at: Date.now() + tokens.expires_in * 1000,
  hub_id: userInfo.hub_id,  // Provider-specific metadata
});
const encrypted = encrypt(tokenData);
// Store encrypted.encryptedData, encrypted.iv, encrypted.tag
```

**No migration needed** — both tables already exist!

---

## Step 4: Add to Frontend Registry

File: `src/lib/integrations/registry.ts`

### 4.1 Add the Provider

```typescript
export const PROVIDERS: Record<string, IntegrationProvider> = {
  // ... existing providers
  
  hubspot_oauth: {
    key: 'hubspot_oauth',
    name: 'HubSpot',
    description: 'CRM platform for contacts, companies, and deals',
    website: 'https://hubspot.com',
    logo: '/integrations/hubspot.svg',
    authType: 'oauth',
    authLabel: 'HubSpot Account',
    oauthScopes: [
      'crm.objects.contacts.read',
      'crm.objects.contacts.write',
      'crm.objects.companies.read',
    ],
  },
};
```

### 4.2 Add Integration Definitions

```typescript
export const INTEGRATIONS: IntegrationDefinition[] = [
  // ... existing integrations
  
  // HubSpot - Lookup Contact (ENRICH from user's CRM)
  {
    key: 'hubspot_oauth.lookup_contact',
    providerKey: 'hubspot_oauth',
    actionKey: 'lookup_contact',
    name: 'Lookup Contact',
    description: 'Find a contact in your HubSpot CRM by email and get their properties',
    tags: ['CRM', 'HubSpot', 'contact', 'enrichment', 'lookup'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'Email to search for in your HubSpot',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@example.com',
      },
    ],
    output: {
      primaryField: 'lifecyclestage',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.hubapi.com/crm/v3/objects/contacts',
      authHeader: 'Authorization', // Bearer token
    },
  },
  
  // HubSpot - Create Contact (PUSH to user's CRM)
  {
    key: 'hubspot_oauth.create_contact',
    providerKey: 'hubspot_oauth',
    actionKey: 'create_contact',
    name: 'Create/Update Contact',
    description: 'Create or update a contact in your HubSpot CRM',
    tags: ['CRM', 'HubSpot', 'contact', 'create', 'sync', 'push'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@example.com',
      },
      {
        key: 'firstname',
        label: 'First Name',
        required: false,
        type: 'string',
        placeholder: 'e.g., John',
      },
      {
        key: 'lastname',
        label: 'Last Name',
        required: false,
        type: 'string',
        placeholder: 'e.g., Doe',
      },
      {
        key: 'company',
        label: 'Company',
        required: false,
        type: 'string',
        placeholder: 'e.g., Acme Inc',
      },
    ],
    output: {
      primaryField: 'id',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.hubapi.com/crm/v3/objects/contacts',
      authHeader: 'Authorization',
    },
  },
];
```

---

## Step 5: Create OAuth Service (Frontend)

File: `src/lib/integrations/hubspot/oauth-service.ts`

```typescript
/**
 * HubSpot OAuth Service
 * Handles OAuth flow for HubSpot CRM integration
 */

import { listsDb } from '@/db/lists-drizzle';
import { oauthConnections } from '@/db/schema';
import { encrypt } from '@/lib/encryption';
import { eq, and, isNull } from 'drizzle-orm';

const HUBSPOT_SCOPES = [
  'crm.objects.contacts.read',
  'crm.objects.contacts.write',
  'crm.objects.companies.read',
];

interface HubSpotTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

interface HubSpotUserInfo {
  portalId: number;
  user: string;
  hub_domain: string;
}

interface OAuthStatePayload {
  userId: string;
  timestamp: number;
  nonce: string;
}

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
   * Fetch portal/user info from HubSpot using access token
   */
  async getUserInfo(accessToken: string): Promise<HubSpotUserInfo> {
    const response = await fetch(
      'https://api.hubapi.com/oauth/v1/access-tokens/' + accessToken,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to fetch HubSpot user info: ${response.statusText}`);
    }

    const data = await response.json();
    return {
      portalId: data.hub_id,
      user: data.user,
      hub_domain: data.hub_domain,
    };
  }

  /**
   * Store OAuth connection in database with encrypted tokens
   */
  async storeConnection(
    userId: string,
    tokens: HubSpotTokens,
    userInfo: HubSpotUserInfo
  ): Promise<string> {
    // Encrypt tokens
    const encryptedAccess = encrypt(tokens.access_token);
    const encryptedRefresh = encrypt(tokens.refresh_token);

    const tokenExpiresAt = new Date(Date.now() + tokens.expires_in * 1000);
    const scopes = HUBSPOT_SCOPES.join(' ');

    // Check if connection already exists for this portal
    const existing = await listsDb
      .select({ id: oauthConnections.id })
      .from(oauthConnections)
      .where(
        and(
          eq(oauthConnections.userId, userId),
          eq(oauthConnections.provider, 'hubspot'),
          eq(oauthConnections.providerAccountId, String(userInfo.portalId))
        )
      )
      .limit(1);

    if (existing.length > 0) {
      // Update existing connection
      await listsDb
        .update(oauthConnections)
        .set({
          providerEmail: userInfo.user,
          providerName: userInfo.hub_domain,
          encryptedAccessToken: encryptedAccess.encryptedData,
          iv: encryptedAccess.iv,
          tag: encryptedAccess.tag,
          encryptedRefreshToken: encryptedRefresh.encryptedData,
          ivRefresh: encryptedRefresh.iv,
          tagRefresh: encryptedRefresh.tag,
          tokenExpiresAt,
          scopes,
          updatedAt: new Date(),
          revokedAt: null,
        })
        .where(eq(oauthConnections.id, existing[0].id));

      return existing[0].id;
    }

    // Create new connection
    const [connection] = await listsDb
      .insert(oauthConnections)
      .values({
        userId,
        provider: 'hubspot',
        providerAccountId: String(userInfo.portalId),
        providerEmail: userInfo.user,
        providerName: userInfo.hub_domain,
        encryptedAccessToken: encryptedAccess.encryptedData,
        iv: encryptedAccess.iv,
        tag: encryptedAccess.tag,
        encryptedRefreshToken: encryptedRefresh.encryptedData,
        ivRefresh: encryptedRefresh.iv,
        tagRefresh: encryptedRefresh.tag,
        tokenExpiresAt,
        scopes,
      })
      .returning({ id: oauthConnections.id });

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
      throw new Error('Failed to refresh HubSpot token');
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

      // 10 minute expiry for CSRF protection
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
```

---

## Step 6: Create API Routes

### Auth Route (Start OAuth Flow)

File: `src/app/api/integrations/hubspot/auth/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getHubSpotOAuthService } from '@/lib/integrations/hubspot/oauth-service';

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const oauthService = getHubSpotOAuthService();
    const authUrl = oauthService.generateAuthUrl(session.user.id);

    return NextResponse.json({ url: authUrl });
  } catch (error) {
    console.error('Error generating HubSpot OAuth URL:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate auth URL' },
      { status: 500 }
    );
  }
}
```

### Callback Route (Handle OAuth Response)

File: `src/app/api/integrations/hubspot/callback/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { getHubSpotOAuthService } from '@/lib/integrations/hubspot/oauth-service';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';

  // Handle errors
  if (error) {
    console.error('HubSpot OAuth error:', error);
    const errorUrl = new URL('/integrations/hubspot/error', baseUrl);
    errorUrl.searchParams.set('error', error);
    return NextResponse.redirect(errorUrl);
  }

  if (!code || !state) {
    const errorUrl = new URL('/integrations/hubspot/error', baseUrl);
    errorUrl.searchParams.set('error', 'missing_params');
    return NextResponse.redirect(errorUrl);
  }

  try {
    const oauthService = getHubSpotOAuthService();

    // Validate state (CSRF protection)
    const userId = oauthService.decodeState(state);

    // Exchange code for tokens
    const tokens = await oauthService.exchangeCode(code);

    // Get user/portal info
    const userInfo = await oauthService.getUserInfo(tokens.access_token);

    // Store connection
    const connectionId = await oauthService.storeConnection(userId, tokens, userInfo);

    // Redirect to success page
    const successUrl = new URL('/integrations/hubspot/success', baseUrl);
    successUrl.searchParams.set('connectionId', connectionId);
    successUrl.searchParams.set('portal', userInfo.hub_domain);

    return NextResponse.redirect(successUrl);
  } catch (error) {
    console.error('HubSpot OAuth callback error:', error);

    const errorUrl = new URL('/integrations/hubspot/error', baseUrl);
    errorUrl.searchParams.set(
      'error',
      error instanceof Error ? error.message : 'exchange_failed'
    );

    return NextResponse.redirect(errorUrl);
  }
}
```

---

## Step 7: Create OAuth Button Component

File: `src/components/integrations/hubspot/hubspot-oauth-button.tsx`

```typescript
'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface HubSpotOAuthButtonProps {
  onSuccess: (connectionId: string, portal: string) => void;
  onError?: (error: string) => void;
  buttonText?: string;
  disabled?: boolean;
}

interface OAuthMessage {
  type: 'HUBSPOT_OAUTH_SUCCESS' | 'HUBSPOT_OAUTH_ERROR';
  connectionId?: string;
  portal?: string;
  error?: string;
}

export function HubSpotOAuthButton({
  onSuccess,
  onError,
  buttonText = 'Connect HubSpot',
  disabled = false,
}: HubSpotOAuthButtonProps) {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    const handleMessage = (event: MessageEvent<OAuthMessage>) => {
      if (event.origin !== window.location.origin) return;

      const { type, connectionId, portal, error } = event.data;

      if (type === 'HUBSPOT_OAUTH_SUCCESS' && connectionId && portal) {
        setLoading(false);
        toast({
          title: 'Connected successfully',
          description: `Connected to ${portal}`,
        });
        onSuccess(connectionId, portal);
      } else if (type === 'HUBSPOT_OAUTH_ERROR') {
        setLoading(false);
        const errorMessage = error || 'Failed to connect HubSpot';
        toast({
          title: 'Connection failed',
          description: errorMessage,
          variant: 'destructive',
        });
        onError?.(errorMessage);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onSuccess, onError, toast]);

  const handleConnect = async () => {
    setLoading(true);

    try {
      const response = await fetch('/api/integrations/hubspot/auth');

      if (!response.ok) {
        throw new Error('Failed to get authorization URL');
      }

      const { url } = await response.json();

      // Open OAuth popup
      const width = 500;
      const height = 700;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;

      const popup = window.open(
        url,
        'hubspot-oauth',
        `width=${width},height=${height},left=${left},top=${top}`
      );

      if (!popup) {
        throw new Error('Popup blocked. Please allow popups for this site.');
      }

      // Monitor popup
      const checkInterval = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkInterval);
          setLoading(false);
        }
      }, 500);
    } catch (error) {
      setLoading(false);
      toast({
        title: 'Failed to connect',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
      onError?.(error instanceof Error ? error.message : 'Unknown error');
    }
  };

  return (
    <Button
      onClick={handleConnect}
      disabled={disabled || loading}
      variant="outline"
      className="w-full"
    >
      {loading ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Connecting...
        </>
      ) : (
        <>
          {/* HubSpot icon */}
          <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.984 2.21 2.21 0 00-4.42 0c0 .873.517 1.625 1.257 1.984v2.846a6.018 6.018 0 00-2.906 1.312L6.39 3.97a2.274 2.274 0 00.093-.608 2.226 2.226 0 10-.94 1.818l6.844 5.235a6.035 6.035 0 00-.807 3.01 6.02 6.02 0 00.94 3.218l-2.14 2.14a2.12 2.12 0 00-.638-.104 2.138 2.138 0 102.138 2.138c0-.224-.04-.438-.104-.638l2.115-2.115a6.017 6.017 0 009.063-5.639 6.035 6.035 0 00-4.79-5.495zm-1.096 9.218a3.562 3.562 0 110-7.125 3.562 3.562 0 010 7.125z" />
          </svg>
          {buttonText}
        </>
      )}
    </Button>
  );
}
```

---

## Step 8: Create Success/Error Pages

### Success Page

File: `src/app/integrations/hubspot/success/page.tsx`

```typescript
'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle } from 'lucide-react';

export default function HubSpotSuccessPage() {
  const searchParams = useSearchParams();
  const connectionId = searchParams.get('connectionId');
  const portal = searchParams.get('portal');

  useEffect(() => {
    // Notify opener window
    if (window.opener && connectionId && portal) {
      window.opener.postMessage(
        {
          type: 'HUBSPOT_OAUTH_SUCCESS',
          connectionId,
          portal,
        },
        window.location.origin
      );
      
      // Close popup after short delay
      setTimeout(() => window.close(), 1500);
    }
  }, [connectionId, portal]);

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <CheckCircle className="mx-auto h-16 w-16 text-green-500" />
        <h1 className="mt-4 text-2xl font-bold">Connected!</h1>
        <p className="mt-2 text-muted-foreground">
          Successfully connected to {portal}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">
          This window will close automatically...
        </p>
      </div>
    </div>
  );
}
```

### Error Page

File: `src/app/integrations/hubspot/error/page.tsx`

```typescript
'use client';

import { useSearchParams } from 'next/navigation';
import { XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function HubSpotErrorPage() {
  const searchParams = useSearchParams();
  const error = searchParams.get('error');

  const handleRetry = () => {
    if (window.opener) {
      window.opener.postMessage(
        { type: 'HUBSPOT_OAUTH_ERROR', error },
        window.location.origin
      );
    }
    window.close();
  };

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <XCircle className="mx-auto h-16 w-16 text-red-500" />
        <h1 className="mt-4 text-2xl font-bold">Connection Failed</h1>
        <p className="mt-2 text-muted-foreground">
          {error || 'An unknown error occurred'}
        </p>
        <Button onClick={handleRetry} className="mt-4">
          Close and Retry
        </Button>
      </div>
    </div>
  );
}
```

---

## Step 9: Add Backend Worker Support

File: `ai-enrichement-aws/lambdas/integration-worker/services/hubspot_oauth_service.py`

```python
"""
HubSpot OAuth Service for AWS Lambda Integration Worker
Handles OAuth token management and refresh for HubSpot API calls
"""

import logging
from datetime import datetime
from typing import Dict, Any, Optional
import asyncpg
import httpx

from utils.encryption import decrypt, encrypt_token
from utils.secrets import get_database_credentials

logger = logging.getLogger(__name__)

_hubspot_credentials_cache: Dict[str, Dict[str, Any]] = {}


class HubSpotOAuthService:
    """
    Service for managing HubSpot OAuth credentials in AWS Lambda
    """
    
    def __init__(self):
        self.client_id: Optional[str] = None
        self.client_secret: Optional[str] = None
        self._secrets_loaded = False
    
    async def _load_credentials(self):
        """Load HubSpot OAuth credentials from secrets"""
        if self._secrets_loaded:
            return
        
        secrets = await get_database_credentials()
        self.client_id = secrets.get('HUBSPOT_CLIENT_ID')
        self.client_secret = secrets.get('HUBSPOT_CLIENT_SECRET')
        
        if not self.client_id or not self.client_secret:
            raise Exception("HUBSPOT_CLIENT_ID or HUBSPOT_CLIENT_SECRET not found")
        
        self._secrets_loaded = True
    
    async def get_connection(
        self,
        connection_id: str,
        user_id: str
    ) -> Optional[Dict[str, Any]]:
        """Fetch OAuth connection from database"""
        cache_key = f"hubspot:{connection_id}:{user_id}"
        if cache_key in _hubspot_credentials_cache:
            return _hubspot_credentials_cache[cache_key]
        
        db_creds = await get_database_credentials()
        neon_url = db_creds.get('NEON_LISTS_DATABASE_URL')
        
        if neon_url.startswith('postgresql+asyncpg://'):
            neon_url = neon_url.replace('postgresql+asyncpg://', 'postgresql://', 1)
        
        conn = None
        try:
            conn = await asyncpg.connect(neon_url)
            row = await conn.fetchrow(
                """
                SELECT 
                    id, user_id, provider, provider_account_id,
                    encrypted_access_token, iv, tag,
                    encrypted_refresh_token, iv_refresh, tag_refresh,
                    token_expires_at, scopes, revoked_at
                FROM oauth_connections 
                WHERE id = $1 AND user_id = $2 
                  AND provider = 'hubspot' AND revoked_at IS NULL
                LIMIT 1
                """,
                connection_id,
                user_id
            )
            
            if not row:
                return None
            
            connection_data = {
                'id': row['id'],
                'userId': row['user_id'],
                'providerAccountId': row['provider_account_id'],
                'encryptedAccessToken': row['encrypted_access_token'],
                'iv': row['iv'],
                'tag': row['tag'],
                'encryptedRefreshToken': row['encrypted_refresh_token'],
                'ivRefresh': row['iv_refresh'],
                'tagRefresh': row['tag_refresh'],
                'tokenExpiresAt': row['token_expires_at'],
            }
            
            _hubspot_credentials_cache[cache_key] = connection_data
            return connection_data
            
        finally:
            if conn:
                await conn.close()
    
    async def get_valid_access_token(
        self,
        connection_id: str,
        user_id: str
    ) -> str:
        """Get valid access token, refreshing if expired"""
        await self._load_credentials()
        
        connection = await self.get_connection(connection_id, user_id)
        if not connection:
            raise Exception(f"HubSpot connection {connection_id} not found")
        
        # Decrypt tokens
        access_token = await decrypt(
            connection['encryptedAccessToken'],
            connection['iv'],
            connection['tag']
        )
        
        # Check expiry
        expires_at = connection.get('tokenExpiresAt')
        if expires_at and datetime.now() > expires_at:
            # Token expired, refresh it
            refresh_token = await decrypt(
                connection['encryptedRefreshToken'],
                connection['ivRefresh'],
                connection['tagRefresh']
            )
            
            access_token = await self._refresh_token(
                connection_id, 
                refresh_token
            )
        
        return access_token
    
    async def _refresh_token(
        self, 
        connection_id: str, 
        refresh_token: str
    ) -> str:
        """Refresh expired access token"""
        async with httpx.AsyncClient() as client:
            response = await client.post(
                'https://api.hubapi.com/oauth/v1/token',
                data={
                    'grant_type': 'refresh_token',
                    'client_id': self.client_id,
                    'client_secret': self.client_secret,
                    'refresh_token': refresh_token,
                }
            )
            
            if response.status_code != 200:
                raise Exception(f"HubSpot token refresh failed: {response.text}")
            
            tokens = response.json()
            
            # Update database with new tokens
            await self._update_tokens(
                connection_id,
                tokens['access_token'],
                tokens['refresh_token'],
                tokens['expires_in']
            )
            
            return tokens['access_token']
    
    async def _update_tokens(
        self,
        connection_id: str,
        access_token: str,
        refresh_token: str,
        expires_in: int
    ):
        """Update tokens in database after refresh"""
        encrypted_access = await encrypt_token(access_token)
        encrypted_refresh = await encrypt_token(refresh_token)
        
        expires_at = datetime.now().timestamp() + expires_in
        
        db_creds = await get_database_credentials()
        neon_url = db_creds.get('NEON_LISTS_DATABASE_URL')
        
        conn = await asyncpg.connect(neon_url)
        try:
            await conn.execute(
                """
                UPDATE oauth_connections
                SET encrypted_access_token = $1, iv = $2, tag = $3,
                    encrypted_refresh_token = $4, iv_refresh = $5, tag_refresh = $6,
                    token_expires_at = $7, updated_at = NOW()
                WHERE id = $8
                """,
                encrypted_access['data'], encrypted_access['iv'], encrypted_access['tag'],
                encrypted_refresh['data'], encrypted_refresh['iv'], encrypted_refresh['tag'],
                datetime.fromtimestamp(expires_at),
                connection_id
            )
        finally:
            await conn.close()
        
        # Clear cache
        for key in list(_hubspot_credentials_cache.keys()):
            if connection_id in key:
                del _hubspot_credentials_cache[key]
```

---

## Step 10: Add HubSpot API Service

File: `ai-enrichement-aws/lambdas/integration-worker/services/hubspot_service.py`

```python
"""
HubSpot API Service
Executes HubSpot CRM operations using OAuth tokens
"""

import logging
from typing import Dict, Any
import httpx

from services.hubspot_oauth_service import HubSpotOAuthService

logger = logging.getLogger(__name__)


class HubSpotService:
    """Service for HubSpot CRM API operations"""
    
    def __init__(self):
        self.oauth_service = HubSpotOAuthService()
        self.base_url = 'https://api.hubapi.com'
    
    async def execute(
        self,
        integration_key: str,
        connection_id: str,
        user_id: str,
        inputs: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Execute a HubSpot integration action"""
        
        # Get valid access token (auto-refreshes if expired)
        access_token = await self.oauth_service.get_valid_access_token(
            connection_id, user_id
        )
        
        # Route to appropriate action
        action = integration_key.split('.')[1]
        
        if action == 'lookup_contact':
            return await self._lookup_contact(access_token, inputs)
        elif action == 'create_contact':
            return await self._create_contact(access_token, inputs)
        else:
            raise Exception(f"Unknown HubSpot action: {action}")
    
    async def _lookup_contact(
        self, 
        access_token: str, 
        inputs: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Look up a contact by email"""
        email = inputs.get('email')
        if not email:
            raise Exception("Email is required")
        
        async with httpx.AsyncClient() as client:
            response = await client.post(
                f'{self.base_url}/crm/v3/objects/contacts/search',
                headers={
                    'Authorization': f'Bearer {access_token}',
                    'Content-Type': 'application/json',
                },
                json={
                    'filterGroups': [{
                        'filters': [{
                            'propertyName': 'email',
                            'operator': 'EQ',
                            'value': email
                        }]
                    }],
                    'properties': [
                        'email', 'firstname', 'lastname', 'company',
                        'lifecyclestage', 'hs_lead_status', 'phone'
                    ]
                }
            )
            
            if response.status_code == 401:
                raise Exception("HubSpot token expired or invalid")
            
            data = response.json()
            
            if data.get('total', 0) == 0:
                return {'found': False, 'email': email}
            
            contact = data['results'][0]
            return {
                'found': True,
                'id': contact['id'],
                **contact.get('properties', {})
            }
    
    async def _create_contact(
        self, 
        access_token: str, 
        inputs: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Create or update a contact"""
        email = inputs.get('email')
        if not email:
            raise Exception("Email is required")
        
        properties = {'email': email}
        if inputs.get('firstname'):
            properties['firstname'] = inputs['firstname']
        if inputs.get('lastname'):
            properties['lastname'] = inputs['lastname']
        if inputs.get('company'):
            properties['company'] = inputs['company']
        
        async with httpx.AsyncClient() as client:
            # Try to create first
            response = await client.post(
                f'{self.base_url}/crm/v3/objects/contacts',
                headers={
                    'Authorization': f'Bearer {access_token}',
                    'Content-Type': 'application/json',
                },
                json={'properties': properties}
            )
            
            if response.status_code == 201:
                data = response.json()
                return {
                    'created': True,
                    'id': data['id'],
                    **data.get('properties', {})
                }
            
            # If conflict (409), contact exists - update instead
            if response.status_code == 409:
                # Search for existing contact
                search_resp = await client.post(
                    f'{self.base_url}/crm/v3/objects/contacts/search',
                    headers={
                        'Authorization': f'Bearer {access_token}',
                        'Content-Type': 'application/json',
                    },
                    json={
                        'filterGroups': [{
                            'filters': [{
                                'propertyName': 'email',
                                'operator': 'EQ',
                                'value': email
                            }]
                        }]
                    }
                )
                
                search_data = search_resp.json()
                if search_data.get('total', 0) > 0:
                    contact_id = search_data['results'][0]['id']
                    
                    # Update existing contact
                    update_resp = await client.patch(
                        f'{self.base_url}/crm/v3/objects/contacts/{contact_id}',
                        headers={
                            'Authorization': f'Bearer {access_token}',
                            'Content-Type': 'application/json',
                        },
                        json={'properties': properties}
                    )
                    
                    data = update_resp.json()
                    return {
                        'created': False,
                        'updated': True,
                        'id': data['id'],
                        **data.get('properties', {})
                    }
            
            raise Exception(f"HubSpot API error: {response.status_code} - {response.text}")
```

---

## Step 11: Update Integration Worker Handler

In `ai-enrichement-aws/lambdas/integration-worker/services/integration_service.py`, add routing:

```python
# Import the new service
from services.hubspot_service import HubSpotService

class IntegrationService:
    def __init__(self):
        # ... existing code
        self.hubspot_service = HubSpotService()
    
    async def execute_integration(
        self,
        integration_key: str,
        inputs: Dict[str, Any],
        connection_id: str,
        user_id: str
    ) -> Dict[str, Any]:
        provider = integration_key.split('.')[0]
        
        # ... existing API key providers
        
        # OAuth providers
        if provider == 'hubspot_oauth':
            return await self.hubspot_service.execute(
                integration_key, connection_id, user_id, inputs
            )
        elif provider == 'google_slides':
            return await self.google_slides_service.execute(
                integration_key, connection_id, user_id, inputs
            )
        
        raise Exception(f"Unknown provider: {provider}")
```

---

## Checklist

Before considering an OAuth integration complete:

### Frontend
- [ ] Provider added to `PROVIDERS` with `authType: 'oauth'`
- [ ] Integration definitions added to `INTEGRATIONS`
- [ ] OAuth service created (`lib/integrations/{provider}/oauth-service.ts`)
- [ ] Connection actions created (`lib/integrations/{provider}/connection-actions.ts`)
- [ ] API routes created (`/api/integrations/{provider}/auth` and `/callback`)
- [ ] OAuth button component created
- [ ] Success/error pages created
- [ ] Environment variables documented

### Backend
- [ ] OAuth service created (`services/{provider}_oauth_service.py`)
- [ ] API service created (`services/{provider}_service.py`)
- [ ] Integration worker routing updated
- [ ] Token refresh logic implemented

### Testing
- [ ] OAuth flow works (popup → authorize → callback → stored)
- [ ] Token refresh works when expired
- [ ] Integration actions work with valid token
- [ ] Error handling for invalid/revoked tokens
- [ ] Connection revocation works

### Deployment
- [ ] Environment variables set in production
- [ ] OAuth app registered with provider (redirect URIs configured)
- [ ] Lambda deployed with new services

---

## Provider-Specific Notes

### Google Services (Sheets, Gmail, Calendar)

You can extend the existing Google OAuth:

1. Add scopes to `GOOGLE_SLIDES_SCOPES` in `oauth-service.ts`
2. Create new action handlers in `lib/integrations/google/`
3. The same connection can be used for multiple Google services

### Salesforce

- Uses JWT Bearer flow for server-to-server
- Token refresh is more complex (requires certificate)
- Consider using `jsforce` library

### Slack

- Simpler OAuth flow (no refresh tokens)
- Access tokens don't expire
- Use for notifications/alerts

---

## Need Help?

- Review the existing Google OAuth implementation for patterns
- Check provider's OAuth documentation for specific requirements
- Test with sandbox/developer accounts first

---

## Quick Reference: Implemented Integrations

### Google (Slides, Sheets, Gmail)
```
Frontend:
  src/lib/integrations/google/oauth-service.ts      # OAuth flow
  src/lib/integrations/google/connection-actions.ts # DB operations
  src/lib/integrations/google/slides-actions.ts     # Slides API
  src/lib/integrations/google/sheets-actions.ts     # Sheets API
  src/lib/integrations/google/gmail-actions.ts      # Gmail API
  src/app/api/integrations/google/auth/route.ts     # Start OAuth
  src/app/api/integrations/google/callback/route.ts # Handle callback
  src/components/integrations/google/               # UI components

Backend:
  ai-enrichement-aws/lambdas/integration-worker/services/google_oauth_service.py
  ai-enrichement-aws/lambdas/integration-worker/services/google_slides_service.py
```

### HubSpot
```
Frontend:
  src/lib/integrations/hubspot/oauth-service.ts
  src/lib/integrations/hubspot/connection-actions.ts
  src/app/api/integrations/hubspot/auth/route.ts
  src/app/api/integrations/hubspot/callback/route.ts
  src/app/integrations/hubspot/success/page.tsx
  src/app/integrations/hubspot/error/page.tsx
  src/components/integrations/hubspot/hubspot-oauth-button.tsx

Backend:
  ai-enrichement-aws/lambdas/integration-worker/services/hubspot_oauth_service.py
```

### Slack
```
Frontend:
  src/lib/integrations/slack/oauth-service.ts
  src/lib/integrations/slack/connection-actions.ts
  src/app/api/integrations/slack/auth/route.ts
  src/app/api/integrations/slack/callback/route.ts
  src/app/integrations/slack/success/page.tsx
  src/app/integrations/slack/error/page.tsx
  src/components/integrations/slack/slack-oauth-button.tsx

Backend:
  ai-enrichement-aws/lambdas/integration-worker/services/slack_oauth_service.py
```

### Environment Variables Needed

```bash
# .env (Frontend - Vercel)
NEXT_PUBLIC_BASE_URL=https://blivz.com
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
HUBSPOT_CLIENT_ID=...
HUBSPOT_CLIENT_SECRET=...
SLACK_CLIENT_ID=...
SLACK_CLIENT_SECRET=...

# AWS Secrets Manager (Backend - for token refresh)
# Add to enrichment/database secret:
# GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
# HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET
# (Slack tokens don't expire, so not needed)
```
