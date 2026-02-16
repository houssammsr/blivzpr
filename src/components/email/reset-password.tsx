import * as React from 'react';
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Section,
  Text,
  Tailwind,
} from '@react-email/components';

interface PasswordResetProps {
  userEmail: string;
  resetUrl: string;
  firstName?: string;
}

const PasswordReset = (props: PasswordResetProps) => {
  const {
    userEmail = 'tover7563@gmail.com',
    resetUrl = 'https://example.com/reset-password',
    firstName = 'there',
  } = props;

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>Reset your password - Action required within 1 hour</Preview>
      <Tailwind>
        <Body className="bg-gray-100 py-[40px] font-sans">
          <Container className="mx-auto max-w-[600px] rounded-[8px] bg-white p-[32px]">
            {/* Header */}
            <Section className="mb-[32px] text-center">
              <Heading className="m-0 text-[24px] font-bold text-gray-900">
                Reset Your Password
              </Heading>
            </Section>

            {/* Main Content */}
            <Section className="mb-[32px]">
              <Text className="mb-[16px] text-[16px] leading-[24px] text-gray-700">
                Hi {firstName},
              </Text>
              <Text className="mb-[16px] text-[16px] leading-[24px] text-gray-700">
                We received a request to reset the password for your account associated with{' '}
                <strong>{userEmail}</strong>.
              </Text>
              <Text className="mb-[24px] text-[16px] leading-[24px] text-gray-700">
                Click the button below to create a new password. This link will expire in{' '}
                <strong>1 hour</strong> for security reasons.
              </Text>
            </Section>

            {/* CTA Button */}
            <Section className="mb-[32px] text-center">
              <Button
                href={resetUrl}
                className="box-border inline-block rounded-[6px] bg-red-600 px-[32px] py-[12px] text-[16px] font-medium text-white no-underline"
              >
                Reset Password
              </Button>
            </Section>

            {/* Alternative Link */}
            <Section className="mb-[32px]">
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                If the button above doesn&apos;t work, copy and paste this link into your browser:
              </Text>
              <Link href={resetUrl} className="text-[14px] break-all text-red-600 underline">
                {resetUrl}
              </Link>
            </Section>

            {/* Security Warning */}
            <Section className="mb-[24px] rounded-[6px] border border-yellow-200 bg-yellow-50 p-[16px]">
              <Text className="mb-[8px] text-[14px] leading-[20px] font-medium text-yellow-800">
                ⚠️ Security Alert
              </Text>
              <Text className="m-0 text-[14px] leading-[20px] text-yellow-700">
                If you didn&apos;t request a password reset, please ignore this email and consider
                changing your password immediately if you suspect unauthorized access to your
                account.
              </Text>
            </Section>

            {/* Security Tips */}
            <Section className="mb-[24px] border-t border-gray-200 pt-[24px]">
              <Text className="mb-[12px] text-[14px] leading-[20px] font-medium text-gray-600">
                Password Security Tips:
              </Text>
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                • Use a strong password with at least 8 characters
              </Text>
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                • Include uppercase, lowercase, numbers, and special characters
              </Text>
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                • Don&apos;t reuse passwords from other accounts
              </Text>
              <Text className="text-[14px] leading-[20px] text-gray-600">
                • Never share your password with anyone
              </Text>
            </Section>

            {/* Help Section */}
            <Section className="mb-[24px] rounded-[6px] border border-gray-200 bg-gray-50 p-[16px]">
              <Text className="mb-[8px] text-[14px] leading-[20px] font-medium text-gray-700">
                Need Help?
              </Text>
              <Text className="m-0 text-[14px] leading-[20px] text-gray-600">
                If you&apos;re having trouble resetting your password or didn&apos;t request this
                change, please contact our support team immediately.
              </Text>
            </Section>

            {/* Footer */}
            <Section className="border-t border-gray-200 pt-[24px]">
              <Text className="m-0 mb-[8px] text-[12px] leading-[16px] text-gray-500">
                This password reset request was sent to {userEmail}. The reset link will expire on{' '}
                {new Date(Date.now() + 60 * 60 * 1000).toLocaleString()}.
              </Text>
              <Text className="m-0 mb-[8px] text-[12px] leading-[16px] text-gray-500">
                © 2025 Your Company Name. All rights reserved.
              </Text>
              <Text className="m-0 text-[12px] leading-[16px] text-gray-500">
                123 Business Street, Suite 100, City, State 12345
              </Text>
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};

PasswordReset.PreviewProps = {
  userEmail: 'tover7563@gmail.com',
  resetUrl: 'https://example.com/reset-password?token=abc123xyz789',
  firstName: 'John',
};

export default PasswordReset;
