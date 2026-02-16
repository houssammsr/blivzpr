import ResetPasswordForm from '@/components/auth/reset-password-form';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Reset Password',
  description: 'Reset your password to regain access to your account',
};

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
