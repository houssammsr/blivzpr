import { betterFetch } from '@better-fetch/fetch';
import type { auth } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';

type Session = typeof auth.$Infer.Session;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  
  const { data: session } = await betterFetch<Session>('/api/auth/get-session', {
    baseURL: request.nextUrl.origin,
    headers: {
      cookie: request.headers.get('cookie') || '',
    },
  });

  // Check if user is authenticated
  if (!session) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Protect admin routes - check for admin role
  if (pathname.startsWith('/admin')) {
    const userRole = session.user?.role || 'user';
    if (userRole !== 'admin') {
      // Non-admin users get redirected to dashboard
      return NextResponse.redirect(new URL('/lists', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};
