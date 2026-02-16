'use server';

import { Resend } from 'resend';
import EmailVerification from '@/components/email/email-verification';
// Import other email templates as you create them
import PasswordReset from '@/components/email/reset-password';
import { ReactElement } from 'react';

const resend = new Resend(process.env.RESEND_API_KEY);

type EmailTemplate = 'verification' | 'reset-password' | 'welcome'; // Add other template types as needed

interface SendEmailProps {
  template: EmailTemplate;
  email: string;
  data: Record<string, any>;
}

export async function sendEmail({ template, email, data }: SendEmailProps) {
  try {
    let emailComponent: ReactElement;
    let subject = '';

    switch (template) {
      case 'verification':
        emailComponent = EmailVerification({
          userEmail: email,
          verificationUrl: data.verificationUrl,
          firstName: data.firstName || 'there',
        });
        subject = 'Verify your email address';
        break;
      case 'reset-password':
        emailComponent = PasswordReset({
          userEmail: email,
          resetUrl: data.resetUrl,
          firstName: data.firstName || 'there',
        });
        subject = 'Reset your password';
        break;
      case 'welcome':
        throw new Error('Welcome template not implemented yet');
      default:
        throw new Error(`Unknown email template: ${template}`);
    }

    const { data: responseData, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'App <notifications@example.com>',
      to: email,
      subject: subject,
      react: emailComponent,
    });

    if (error) {
      console.error('Email sending failed:', error);
      return { success: false, error };
    }

    return { success: true, data: responseData };
  } catch (error) {
    console.error('Email sending error:', error);
    return { success: false, error: String(error) };
  }
}

export async function sendVerificationEmail(
  email: string,
  verificationUrl: string,
  firstName?: string,
) {
  return sendEmail({
    template: 'verification',
    email,
    data: {
      verificationUrl,
      firstName,
    },
  });
}

export async function sendPasswordResetEmail(email: string, resetUrl: string, firstName?: string) {
  return sendEmail({
    template: 'reset-password',
    email,
    data: {
      resetUrl,
      firstName,
    },
  });
}
