import { Metadata } from 'next';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Authentication Error',
  description: 'There was an error during the authentication process',
};

export default function LoginErrorPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-5">
      {/* Left side - Image with quote */}
      <div className="hidden lg:block lg:col-span-2 relative">
        <div className="fixed inset-y-0 left-0 w-2/5">
          <img
            src="/bg-image/bg-login-light.png"
            alt=""
            className="h-full w-full object-cover dark:hidden"
          />
          <img
            src="/bg-image/bg-login-dark.png"
            alt=""
            className="hidden h-full w-full object-cover dark:block"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-black/30" />

          <div className="absolute bottom-12 left-12 right-12">
            <blockquote className="space-y-4">
              <p className="text-xl font-medium text-white text-balance leading-relaxed">
                &ldquo;The best way to predict the future is to create it.&rdquo;
              </p>
              <footer className="text-sm text-white/80">&mdash; Peter Drucker</footer>
            </blockquote>
          </div>
        </div>
      </div>

      {/* Right side */}
      <div className="flex flex-col p-6 lg:col-span-3 lg:p-12 bg-background">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="Go home">
            <Icons.logo className="h-8 w-8" />
          </Link>
          <Link
            href="/sign-up"
            className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Sign up
          </Link>
        </div>

        {/* Content container */}
        <div className="m-auto w-full max-w-xs">
          {/* Title */}
          <div className="mb-8 space-y-2">
            <h1 className="text-2xl font-semibold">Authentication failed</h1>
            <p className="text-muted-foreground text-sm">
              There was an error signing in with your social account.
            </p>
          </div>

          <div className="space-y-6">
            <Button asChild className="w-full">
              <Link href="/login">Try Again with Email</Link>
            </Button>

            {/* Sign up link */}
            <p className="text-center text-sm text-muted-foreground">
              Don&apos;t have an account?{' '}
              <Link href="/sign-up" className="font-medium text-primary hover:underline">
                Create account
              </Link>
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-auto text-center text-xs text-muted-foreground">
          By continuing, you agree to our{' '}
          <Link href="#" className="underline hover:text-foreground">
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="underline hover:text-foreground">
            Privacy Policy
          </Link>
        </div>
      </div>
    </div>
  );
}
