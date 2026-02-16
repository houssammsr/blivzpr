import { Metadata } from 'next';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Reset Password Error',
  description: 'Invalid or expired password reset link',
};

export default function ResetPasswordErrorPage() {
  return (
    <div className="flex min-h-screen bg-zinc-50 px-4 py-16 md:py-32 dark:bg-transparent">
      <div className="bg-card m-auto h-fit w-full max-w-sm rounded-[calc(var(--radius)+.125rem)] border p-0.5 shadow-md dark:[--color-muted:var(--color-zinc-900)]">
        <div className="p-8 pb-6">
          <div>
            <Link href="/" aria-label="go home">
              <Icons.logo className="h-8 w-8" />
            </Link>
            <h1 className="mt-4 mb-1 text-xl font-semibold">Invalid Reset Link</h1>
            <p className="text-sm">The password reset link you used is invalid or has expired.</p>
          </div>

          <div className="mt-6 space-y-6">
            <Button asChild className="w-full">
              <Link href="/forget-password">Request New Reset Link</Link>
            </Button>
          </div>
        </div>

        <div className="bg-muted rounded-(--radius) border p-3">
          <p className="text-accent-foreground text-center text-sm">
            Remember your password?
            <Button asChild variant="link" className="px-2">
              <Link href="/login">Sign In</Link>
            </Button>
          </p>
        </div>
      </div>
    </div>
  );
}
