import { NextRequest, NextResponse } from 'next/server';
import { getSlackOAuthService } from '@/lib/integrations/slack/oauth-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/integrations/slack/callback
 * Handles the OAuth callback from Slack
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';

  // Handle Slack OAuth errors
  if (error) {
    console.error('Slack OAuth error:', error);
    const errorUrl = new URL('/integrations/slack/error', baseUrl);
    errorUrl.searchParams.set('error', error);
    return NextResponse.redirect(errorUrl);
  }

  // Validate required parameters
  if (!code || !state) {
    const errorUrl = new URL('/integrations/slack/error', baseUrl);
    errorUrl.searchParams.set('error', 'missing_params');
    return NextResponse.redirect(errorUrl);
  }

  try {
    const oauthService = getSlackOAuthService();

    // Decode and validate state (CSRF protection)
    const userId = oauthService.decodeState(state);

    // Exchange authorization code for tokens
    const oauthData = await oauthService.exchangeCode(code);

    // Store connection in database
    const connectionId = await oauthService.storeConnection(userId, oauthData);

    // Redirect to success page
    const successUrl = new URL('/integrations/slack/success', baseUrl);
    successUrl.searchParams.set('connectionId', connectionId);
    successUrl.searchParams.set('workspace', oauthData.team.name);

    return NextResponse.redirect(successUrl);
  } catch (error) {
    console.error('Slack OAuth callback error:', error);

    const errorUrl = new URL('/integrations/slack/error', baseUrl);
    errorUrl.searchParams.set(
      'error',
      error instanceof Error ? error.message : 'exchange_failed'
    );

    return NextResponse.redirect(errorUrl);
  }
}
