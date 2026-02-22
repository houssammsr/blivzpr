import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getGoogleOAuthService } from '@/lib/integrations/google/oauth-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/integrations/google/auth
 * Returns the Google OAuth authorization URL for the current user
 */
export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const oauthService = getGoogleOAuthService();
    const authUrl = oauthService.generateAuthUrl(session.user.id);

    return NextResponse.json({ url: authUrl });
  } catch (error) {
    console.error('Error generating Google OAuth URL:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate auth URL' },
      { status: 500 }
    );
  }
}
