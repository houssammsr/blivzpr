import { NextRequest, NextResponse } from 'next/server';
import { getGoogleOAuthService } from '@/lib/integrations/google/oauth-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/integrations/google/callback
 * Handles the OAuth callback from Google
 * Exchanges code for tokens and stores the connection
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';

  // Handle Google OAuth errors
  if (error) {
    console.error('Google OAuth error:', error);
    const errorUrl = new URL('/integrations/google/error', baseUrl);
    errorUrl.searchParams.set('error', error);
    return NextResponse.redirect(errorUrl);
  }

  // Validate required parameters
  if (!code || !state) {
    const errorUrl = new URL('/integrations/google/error', baseUrl);
    errorUrl.searchParams.set('error', 'missing_params');
    return NextResponse.redirect(errorUrl);
  }

  try {
    const oauthService = getGoogleOAuthService();

    // Decode and validate state (includes CSRF protection via timestamp)
    const userId = oauthService.decodeState(state);

    // Exchange authorization code for tokens
    const tokens = await oauthService.exchangeCode(code);

    // Get user info from Google
    const userInfo = await oauthService.getUserInfo(tokens.access_token);

    // Store connection in database with encrypted tokens
    const connectionId = await oauthService.storeConnection(
      userId,
      tokens,
      userInfo
    );

    // Redirect to success page
    // The success page will communicate with the opener window and close itself
    const successUrl = new URL('/integrations/google/success', baseUrl);
    successUrl.searchParams.set('connectionId', connectionId);
    successUrl.searchParams.set('email', userInfo.email);

    return NextResponse.redirect(successUrl);
  } catch (error) {
    console.error('Google OAuth callback error:', error);

    const errorUrl = new URL('/integrations/google/error', baseUrl);
    errorUrl.searchParams.set(
      'error',
      error instanceof Error ? error.message : 'exchange_failed'
    );

    return NextResponse.redirect(errorUrl);
  }
}
