'use client';

import { resetPassword } from '@/lib/email/email-password';
import Link from 'next/link';
import { useActionState, useEffect, useState, Suspense } from 'react';
import { Icons } from '../icons';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Input } from '../ui/input';
import { toast } from 'sonner';
import { useRouter, useSearchParams } from 'next/navigation';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CheckCircle } from 'lucide-react';

// Content component that uses useSearchParams
function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const [passwordsMatch, setPasswordsMatch] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const initialState = { success: false, error: '' };
  const [state, formAction, pending] = useActionState(resetPassword, initialState);

  useEffect(() => {
    if (!token) {
      router.push('/reset-password/error');
    }
  }, [token, router]);

  useEffect(() => {
    if (state.error) {
      if (state.error.includes('Invalid or expired reset token')) {
        router.push('/reset-password/error');
      } else {
        toast.error(state.error);
      }
    }
  }, [state.error, router]);

  useEffect(() => {
    if (state.success) {
      toast.success('Password reset successfully!');
      setTimeout(() => {
        router.push('/login');
      }, 2000);
    }
  }, [state.success, router]);

  useEffect(() => {
    if (confirmPassword && password !== confirmPassword) {
      setPasswordsMatch(false);
    } else {
      setPasswordsMatch(true);
    }
  }, [password, confirmPassword]);

  const handleSubmit = (formData: FormData) => {
    if (token) {
      formData.append('token', token);
      formAction(formData);
    } else {
      router.push('/reset-password/error');
    }
  };

  if (!token) {
    return null;
  }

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
            <h1 className="text-2xl font-semibold">Reset your password</h1>
            <p className="text-muted-foreground text-sm">
              Enter a new password for your account
            </p>
          </div>

          <div className="space-y-6">
            {state.success ? (
              <Alert className="border-green-800 bg-green-950 text-green-300">
                <CheckCircle className="h-4 w-4 text-green-400" />
                <AlertDescription>
                  Password reset successful! Redirecting you to login...
                </AlertDescription>
              </Alert>
            ) : (
              <form action={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="password" className="block text-sm">
                    New Password
                  </Label>
                  <Input
                    type="password"
                    required
                    name="password"
                    id="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    disabled={pending}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword" className="block text-sm">
                    Confirm Password
                  </Label>
                  <Input
                    type="password"
                    required
                    name="confirmPassword"
                    id="confirmPassword"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    disabled={pending}
                  />
                  {!passwordsMatch && confirmPassword && (
                    <p className="text-sm text-red-500">Passwords do not match</p>
                  )}
                </div>

                <Button
                  className="w-full"
                  disabled={pending || !passwordsMatch || !password || !confirmPassword}
                >
                  {pending ? (
                    <>
                      <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />
                      Resetting...
                    </>
                  ) : (
                    'Reset Password'
                  )}
                </Button>
              </form>
            )}

            {/* Sign in link */}
            <p className="text-center text-sm text-muted-foreground">
              Remember your password?{' '}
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

// Loading fallback component
function ResetPasswordFallback() {
  return (
    <div className="grid min-h-screen lg:grid-cols-5">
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
        </div>
      </div>
      <div className="flex flex-col p-6 lg:col-span-3 lg:p-12 bg-background">
        <div className="flex items-center justify-between">
          <Icons.logo className="h-8 w-8" />
        </div>
        <div className="m-auto w-full max-w-xs">
          <div className="mb-8 space-y-2">
            <h1 className="text-2xl font-semibold">Reset your password</h1>
            <p className="text-muted-foreground text-sm">Loading reset password form...</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// Main component with Suspense boundary
export default function ResetPasswordForm() {
  return (
    <Suspense fallback={<ResetPasswordFallback />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
