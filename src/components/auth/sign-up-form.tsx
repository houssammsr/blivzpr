'use client';

import { useActionState, useEffect } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { signUp } from '@/lib/auth/actions';
import { Icons } from '../icons';
import SignInSocial from './sign-in-social';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Input } from '../ui/input';

export default function SignupForm() {
  const initialState = { errorMessage: '' };
  const [state, formAction, pending] = useActionState(signUp, initialState);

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
            src="/bg-image/bg-signup-light.png"
            alt=""
            className="h-full w-full object-cover dark:hidden"
          />
          <img
            src="/bg-image/bg-signup-dark.png"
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
            href="/login"
            className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Sign in
          </Link>
        </div>

        {/* Form container */}
        <div className="m-auto w-full max-w-xs">
          {/* Title */}
          <div className="mb-8 space-y-2">
            <h1 className="text-2xl font-semibold">Create account</h1>
            <p className="text-muted-foreground text-sm">
              Enter your details to get started
            </p>
          </div>

          <div className="space-y-6">
            {/* OAuth buttons */}
            <div className="grid grid-cols-2 gap-3">
              <SignInSocial provider="google" disabled={pending}>
                <Icons.google />
                <span>Google</span>
              </SignInSocial>
              <SignInSocial provider="github" disabled={pending}>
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
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="firstname" className="block text-sm">
                    Firstname
                  </Label>
                  <Input type="text" required name="firstname" id="firstname" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastname" className="block text-sm">
                    Lastname
                  </Label>
                  <Input type="text" required name="lastname" id="lastname" />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="email" className="block text-sm">
                  Email
                </Label>
                <Input type="email" required name="email" id="email" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="pwd" className="text-sm">
                  Password
                </Label>
                <Input type="password" required name="pwd" id="pwd" />
              </div>

              <Button className="w-full" disabled={pending}>
                {pending ? (
                  <>
                    <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />
                    Signing up...
                  </>
                ) : (
                  'Create account'
                )}
              </Button>
            </form>

            {/* Sign in link */}
            <p className="text-center text-sm text-muted-foreground">
              Already have an account?{' '}
              <Link href="/login" className="font-medium text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-auto text-center text-xs text-muted-foreground">
          By signing up, you agree to our{' '}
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
