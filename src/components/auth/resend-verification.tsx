'use client';

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useState, useEffect, Suspense } from 'react';
import { Icons } from '../icons';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Input } from '../ui/input';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { resendVerificationEmail, handleVerificationSuccess } from '@/lib/email/email-password';
import { useActionState } from 'react';

// Separate component that uses useSearchParams
function VerificationFormContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get('error');
  const emailParam = searchParams.get('email') || '';
  const [email, setEmail] = useState(emailParam);
  const [showError, setShowError] = useState(!!error);

  const initialState = { success: false, error: '' };
  const [state, formAction, isPending] = useActionState(resendVerificationEmail, initialState);

  useEffect(() => {
    if (!error) {
      handleVerificationSuccess();
      return;
    }

    if (error === 'token_expired') {
      toast.error('Verification link has expired. Please request a new one.');
    } else if (error === 'invalid_token') {
      toast.error('Invalid verification link. Please request a new one.');
    }

    setShowError(true);
  }, [error]);

  useEffect(() => {
    if (state.success) {
      toast.success('Verification email sent successfully!');
      setShowError(false); // Hide error alert on success
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state]);

  if (!error) {
    return null;
  }

  return (
    <div className="bg-card m-auto h-fit w-full max-w-sm rounded-[calc(var(--radius)+.125rem)] border p-0.5 shadow-md dark:[--color-muted:var(--color-zinc-900)]">
      <div className="p-8 pb-6">
        <div>
          <Link href="/" aria-label="go home">
            <Icons.logo className="h-8 w-8" />
          </Link>
          <h1 className="mt-4 mb-1 text-xl font-semibold">Email Verification</h1>
          <p className="text-sm">Resend your verification email to continue</p>
        </div>

        {showError && error && (
          <Alert variant="destructive" className="mt-4">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Verification Required</AlertTitle>
            <AlertDescription>
              {error === 'token_expired'
                ? 'Your verification link has expired. Please request a new one.'
                : error === 'invalid_token'
                  ? 'Invalid verification link. Please request a new one.'
                  : error === 'email_not_verified'
                    ? 'Your email address needs to be verified before you can sign in.'
                    : 'Please verify your email address to continue.'}
            </AlertDescription>
          </Alert>
        )}

        {state.success ? (
          <Alert className="mt-6">
            <CheckCircle2 className="h-4 w-4 !text-green-600" />
            <AlertTitle className="text-green-600">Email Sent</AlertTitle>
            <AlertDescription className="text-green-600">
              A verification email has been sent to {email}. Please check your inbox and follow the
              instructions.
            </AlertDescription>
          </Alert>
        ) : (
          <form action={formAction} className="mt-6 space-y-6">
            <div className="space-y-2">
              <Label htmlFor="email" className="block text-sm">
                Email Address
              </Label>
              <Input
                type="email"
                required
                name="email"
                id="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="Enter your email address"
              />
            </div>

            <Button className="w-full" disabled={isPending}>
              {isPending ? 'Sending...' : 'Send Verification Email'}
            </Button>
          </form>
        )}
      </div>

      <div className="bg-muted rounded-(--radius) border p-3">
        <p className="text-accent-foreground text-center text-sm">
          Remember your credentials?
          <Button asChild variant="link" className="px-2">
            <Link href="/login">Sign in</Link>
          </Button>
        </p>
      </div>
    </div>
  );
}

// Loading fallback component
function VerificationFormFallback() {
  return (
    <div className="bg-card m-auto h-fit w-full max-w-sm rounded-[calc(var(--radius)+.125rem)] border p-0.5 shadow-md dark:[--color-muted:var(--color-zinc-900)]">
      <div className="p-8 pb-6">
        <div>
          <Icons.logo className="h-8 w-8" />
          <h1 className="mt-4 mb-1 text-xl font-semibold">Email Verification</h1>
          <p className="text-sm">Loading verification details...</p>
        </div>
      </div>
    </div>
  );
}

// Main component with Suspense boundary
export default function ResendVerificationForm() {
  return (
    <Suspense fallback={<VerificationFormFallback />}>
      <VerificationFormContent />
    </Suspense>
  );
}
