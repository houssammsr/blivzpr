'use client';

import React, { useState } from 'react';
import { Button } from '../ui/button';
import { signIn } from '@/lib/auth-client';

export default function SignInSocial({
  provider,
  children,
  disabled = false,
  returnTo,
}: {
  provider:
    | 'github'
    | 'apple'
    | 'discord'
    | 'facebook'
    | 'google'
    | 'microsoft'
    | 'spotify'
    | 'twitch'
    | 'twitter'
    | 'dropbox'
    | 'linkedin'
    | 'gitlab'
    | 'tiktok'
    | 'reddit'
    | 'roblox'
    | 'vk'
    | 'kick';
  children: React.ReactNode;
  disabled?: boolean;
  returnTo?: string | null;
}) {
  const [isPending, setIsPending] = useState(false);

  const callbackURL = returnTo && returnTo.startsWith('/') ? returnTo : '/lists';

  const handleSignIn = async () => {
    await signIn.social(
      {
        provider,
        callbackURL,
        errorCallbackURL: '/login/error',
      },
      {
        onRequest: () => {
          setIsPending(true);
        },
        onSuccess: () => {
          setIsPending(false);
        },
        onError: () => {
          setIsPending(false);
        },
      },
    );
  };

  return (
    <Button
      onClick={handleSignIn}
      type="button"
      variant={'outline'}
      disabled={disabled || isPending}
    >
      {children}
    </Button>
  );
}
