'use client';

import { signIn } from '@/lib/auth/actions';
import Link from 'next/link';
import { useActionState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { Icons } from '../icons';
import SignInSocial from './sign-in-social';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Input } from '../ui/input';
import { toast } from 'sonner';

export default function LoginForm() {
  const searchParams = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const initialState = { errorMessage: '' };
  const [state, formAction, pending] = useActionState(signIn, initialState);

  useEffect(() => {
    if (state.errorMessage.length) {
      toast.error(state.errorMessage);
    }
  }, [state.errorMessage]);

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

      {/* Right side - Form */}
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

        {/* Form container */}
        <div className="m-auto w-full max-w-xs">
          {/* Title */}
          <div className="mb-8 space-y-2">
            <h1 className="text-2xl font-semibold">Sign in</h1>
            <p className="text-muted-foreground text-sm">
              Welcome back! Sign in to continue
            </p>
          </div>

          <div className="space-y-6">
            {/* OAuth buttons */}
            <div className="grid grid-cols-2 gap-3">
              <SignInSocial provider="google" disabled={pending} returnTo={returnTo}>
                <Icons.google />
                <span>Google</span>
              </SignInSocial>
              <SignInSocial provider="github" disabled={pending} returnTo={returnTo}>
                <Icons.gitHub />
                <span>GitHub</span>
              </SignInSocial>
            </div>

            {/* Divider */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <div className="border-b border-border" />
              <span className="text-xs text-muted-foreground uppercase tracking-wider">
                or continue with
              </span>
              <div className="border-b border-border" />
            </div>

            {/* Form */}
            <form action={formAction} className="space-y-4">
              {/* Hidden field to pass returnTo to server action */}
              {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}

              <div className="space-y-2">
                <Label htmlFor="email" className="block text-sm">
                  Email
                </Label>
                <Input type="email" required name="email" id="email" />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pwd" className="text-sm">
                    Password
                  </Label>
                  <Link
                    href="/forget-password"
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input type="password" required name="pwd" id="pwd" />
              </div>

              <Button className="w-full" disabled={pending}>
                {pending ? (
                  <>
                    <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  'Sign In'
                )}
              </Button>
            </form>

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
