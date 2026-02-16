'use server';

import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { APIError } from 'better-auth/api';
import type { ErrorCode } from '@/lib/auth';

interface ResendVerificationEmailResponse {
  success: boolean;
  error?: string;
}

interface RequestPasswordResetResponse {
  success: boolean;
  error?: string;
}

interface ResetPasswordResponse {
  success: boolean;
  error?: string;
}

interface ChangePasswordResponse {
  success: boolean;
  error?: string;
}

/**
 * Server action to resend verification email to a user
 * @param previousState The previous state from useActionState
 * @param formData The form data containing the email
 * @returns Response object with success status and optional error message
 */
export async function resendVerificationEmail(
  previousState: ResendVerificationEmailResponse,
  formData: FormData,
): Promise<ResendVerificationEmailResponse> {
  try {
    const email = formData.get('email') as string;

    if (!email || typeof email !== 'string') {
      return { success: false, error: 'Email is required' };
    }

    if (!email.includes('@')) {
      return { success: false, error: 'Invalid email address' };
    }

    await auth.api.sendVerificationEmail({
      body: {
        email,
        callbackURL: '/verify',
      },
    });

    return { success: true };
  } catch (error: any) {
    console.error('Failed to resend verification email:', error);
    return {
      success: false,
      error: 'Oops! Something went wrong. Please try again.',
    };
  }
}

/**
 * Server action to request password reset for a user
 * @param previousState The previous state from useActionState
 * @param formData The form data containing the email
 * @returns Response object with success status and optional error message
 */
export async function requestPasswordReset(
  previousState: RequestPasswordResetResponse,
  formData: FormData,
): Promise<RequestPasswordResetResponse> {
  try {
    const email = formData.get('email') as string;

    if (!email || typeof email !== 'string') {
      return { success: false, error: 'Email is required' };
    }

    if (!email.includes('@')) {
      return { success: false, error: 'Invalid email address' };
    }
    await auth.api.forgetPassword({
      body: {
        email,
        redirectTo: '/reset-password',
      },
    });

    return { success: true };
  } catch (error: any) {
    if (error instanceof APIError) {
      const errorCode = error.body ? (error.body.code as ErrorCode) : 'UNKNOWN';

      switch (errorCode) {
        case 'USER_NOT_FOUND':
          return { success: false, error: 'Oops! Something went wrong. Please try again.' };
        // case 'RATE_LIMIT_EXCEEDED':
        //   return { success: false, error: 'Too many requests. Please try again later.' };
        default:
          console.error('Failed to send password reset email:', error);
          return {
            success: false,
            error: 'Oops! Something went wrong. Please try again.',
          };
      }
    }

    console.error('Failed to send password reset email:', error);
    return {
      success: false,
      error: 'Failed to send password reset email. Please try again later.',
    };
  }
}

/**
 * Server action to reset a user's password using a token
 * @param previousState The previous state from useActionState
 * @param formData The form data containing the new password and token
 * @returns Response object with success status and optional error message
 */
export async function resetPassword(
  previousState: ResetPasswordResponse,
  formData: FormData,
): Promise<ResetPasswordResponse> {
  try {
    const newPassword = formData.get('password') as string;
    const token = formData.get('token') as string;

    if (!newPassword || typeof newPassword !== 'string') {
      return { success: false, error: 'New password is required' };
    }

    if (newPassword.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long' };
    }

    if (!token || typeof token !== 'string') {
      return { success: false, error: 'Reset token is missing' };
    }

    await auth.api.resetPassword({
      body: {
        token,
        newPassword,
      },
    });

    return { success: true };
  } catch (error: any) {
    if (error instanceof APIError) {
      const errorCode = error.body ? (error.body.code as ErrorCode) : 'UNKNOWN';

      switch (errorCode) {
        case 'INVALID_TOKEN':
          return { success: false, error: 'Invalid or expired reset token' };
        case 'PASSWORD_TOO_SHORT':
          return { success: false, error: 'Password must be at least 8 characters long' };
        case 'PASSWORD_TOO_LONG':
          return { success: false, error: 'Password is too long' };
        default:
          console.error('Failed to reset password:', error);
          return {
            success: false,
            error: error.message || 'Failed to reset your password. Please try again later.',
          };
      }
    }

    console.error('Failed to reset password:', error);
    return {
      success: false,
      error: 'Failed to reset your password. Please try again later.',
    };
  }
}

/**
 * Server action to change password for authenticated users
 * @param previousState The previous state from useActionState
 * @param formData The form data containing the current password and new password
 * @returns Response object with success status and optional error message
 */
export async function changePassword(
  previousState: ChangePasswordResponse,
  formData: FormData,
  headers?: Headers,
): Promise<ChangePasswordResponse> {
  try {
    const currentPassword = formData.get('currentPassword') as string;
    const newPassword = formData.get('newPassword') as string;
    const revokeOtherSessions = formData.get('revokeOtherSessions') === 'true';

    if (!currentPassword || typeof currentPassword !== 'string') {
      return { success: false, error: 'Current password is required' };
    }

    if (!newPassword || typeof newPassword !== 'string') {
      return { success: false, error: 'New password is required' };
    }

    if (newPassword.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long' };
    }

    if (currentPassword === newPassword) {
      return { success: false, error: 'New password must be different from current password' };
    }

    await auth.api.changePassword({
      body: {
        currentPassword,
        newPassword,
        revokeOtherSessions,
      },
      headers,
    });

    return { success: true };
  } catch (error: any) {
    console.error('Failed to change password:', error);

    if (error instanceof APIError) {
      const errorCode = error.body ? (error.body.code as ErrorCode) : 'UNKNOWN';

      switch (errorCode) {
        case 'INVALID_PASSWORD':
          return { success: false, error: 'Current password is incorrect' };
        case 'PASSWORD_TOO_SHORT':
          return { success: false, error: 'Password must be at least 8 characters long' };
        case 'PASSWORD_TOO_LONG':
          return { success: false, error: 'Password is too long' };
        default:
          return {
            success: false,
            error: error.message || 'Failed to change password. Please try again later.',
          };
      }
    }

    return {
      success: false,
      error: 'Failed to change password. Please try again later.',
    };
  }
}

/**
 * Called by the verification page if no errors are present
 */
export async function handleVerificationSuccess() {
  redirect('/lists');
}
