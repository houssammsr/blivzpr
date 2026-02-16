'use client';

import { Icons } from '../icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import Link from 'next/link';
import { requestPasswordReset } from '@/lib/email/email-password';
import { useActionState, useEffect } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CheckCircle } from 'lucide-react';

export default function ForgotPasswordForm() {
  const initialState = { success: false, error: '' };
  const [state, formAction, pending] = useActionState(requestPasswordReset, initialState);

  useEffect(() => {
    if (state.error) {
      toast.error(state.error);
    }
  }, [state.error]);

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
            <h1 className="text-2xl font-semibold">Recover password</h1>
            <p className="text-muted-foreground text-sm">
              Enter your email to receive a reset link
            </p>
          </div>

          <div className="space-y-6">
            {state.success ? (
              <Alert className="border-green-800 bg-green-950 text-green-300">
                <CheckCircle className="h-4 w-4 text-green-400" />
                <AlertDescription>
                  Reset link sent! Check your email for instructions to reset your password.
                </AlertDescription>
              </Alert>
            ) : (
              <form action={formAction} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email" className="block text-sm">
                    Email
                  </Label>
                  <Input
                    type="email"
                    required
                    name="email"
                    id="email"
                    placeholder="name@example.com"
                  />
                </div>

                <Button className="w-full" disabled={pending}>
                  {pending ? (
                    <>
                      <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    'Send Reset Link'
                  )}
                </Button>
              </form>
            )}

            <p className="text-center text-sm text-muted-foreground">
              We&apos;ll send you a link to reset your password.
            </p>

            {/* Sign in link */}
            <p className="text-center text-sm text-muted-foreground">
              Remembered your password?{' '}
              <Link href="/login" className="font-medium text-primary hover:underline">
                Sign in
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
