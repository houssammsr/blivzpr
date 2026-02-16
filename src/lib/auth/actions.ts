'use server';

import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { APIError } from 'better-auth/api';
import { db } from '@/db/drizzle';
import { user } from '@/db/schema';
import { eq } from 'drizzle-orm';
import type { ErrorCode } from '@/lib/auth';

interface State {
  errorMessage?: string | null;
}

export async function signIn(prevState: State, formData: FormData) {
  const rawFormData = {
    email: formData.get('email') as string,
    password: formData.get('pwd') as string,
  };

  const { email, password } = rawFormData;

  try {
    await auth.api.signInEmail({
      body: {
        email,
        password,
      },
    });
    console.log('Signed in');
  } catch (error) {
    if (error instanceof APIError) {
      const errorCode = error.body ? (error.body.code as ErrorCode) : 'UNKNOWN';

      switch (errorCode) {
        case 'EMAIL_NOT_VERIFIED':
          redirect(`/verify?error=email_not_verified&email=${encodeURIComponent(email)}`);
        default:
          return { errorMessage: error.message };
      }
    }
    console.error('sign in with email has not worked', error);
    throw error;
  }
  redirect('/lists');
}

export async function signUp(prevState: State, formData: FormData) {
  const rawFormData = {
    email: formData.get('email') as string,
    password: formData.get('pwd') as string,
    firstName: formData.get('firstname'),
    lastName: formData.get('lastname'),
  };

  const { email, password, firstName, lastName } = rawFormData;

  try {
    await auth.api.signUpEmail({
      body: {
        name: `${firstName} ${lastName}`,
        email,
        password,
      },
    });
  } catch (error) {
    if (error instanceof APIError) {
      const errorCode = error.body ? (error.body.code as ErrorCode) : 'UNKNOWN';
      switch (errorCode) {
        case 'PASSWORD_TOO_SHORT':
          return {
            errorMessage:
              'Password is too short. Please use a password with at least 8 characters.',
          };
        default:
          return { errorMessage: 'Oops! Something went wrong. Please try again.' };
      }
    }
    console.error('sign up with email and password has not worked', error);
    return { errorMessage: 'An unexpected error occurred. Please try again.' };
  }

  redirect('/sign-up/success');
}

export async function searchAccount(email: string): Promise<boolean> {
  try {
    const existingUser = await db.select().from(user).where(eq(user.email, email)).limit(1);

    return !!existingUser.length;
  } catch (error) {
    console.error('Error searching for user account:', error);
    return false;
  }
}
