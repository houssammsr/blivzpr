import { NextRequest, NextResponse } from 'next/server';
import { getHubSpotOAuthService } from '@/lib/integrations/hubspot/oauth-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/integrations/hubspot/callback
 * Handles the OAuth callback from HubSpot
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';

  // Handle HubSpot OAuth errors
  if (error) {
    console.error('HubSpot OAuth error:', error);
    const errorUrl = new URL('/integrations/hubspot/error', baseUrl);
    errorUrl.searchParams.set('error', error);
    return NextResponse.redirect(errorUrl);
  }

  // Validate required parameters
  if (!code || !state) {
    const errorUrl = new URL('/integrations/hubspot/error', baseUrl);
    errorUrl.searchParams.set('error', 'missing_params');
    return NextResponse.redirect(errorUrl);
  }

  try {
    const oauthService = getHubSpotOAuthService();

    // Decode and validate state (CSRF protection)
    const userId = oauthService.decodeState(state);

    // Exchange authorization code for tokens
    const tokens = await oauthService.exchangeCode(code);

    // Get portal/user info
    const tokenInfo = await oauthService.getTokenInfo(tokens.access_token);

    // Store connection in database
    const connectionId = await oauthService.storeConnection(userId, tokens, tokenInfo);

    // Redirect to success page
    const successUrl = new URL('/integrations/hubspot/success', baseUrl);
    successUrl.searchParams.set('connectionId', connectionId);
    successUrl.searchParams.set('portal', tokenInfo.hub_domain);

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
