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

interface EmailVerificationProps {
  userEmail: string;
  verificationUrl: string;
  firstName?: string;
}

const EmailVerification = (props: EmailVerificationProps) => {
  const { userEmail, verificationUrl, firstName = 'there' } = props;

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>Verify your email address to complete your account setup</Preview>
      <Tailwind>
        <Body className="bg-gray-100 py-[40px] font-sans">
          <Container className="mx-auto max-w-[600px] rounded-[8px] bg-white p-[32px]">
            {/* Header */}
            <Section className="mb-[32px] text-center">
              <Heading className="m-0 text-[24px] font-bold text-gray-900">
                Verify Your Email Address
              </Heading>
            </Section>

            {/* Main Content */}
            <Section className="mb-[32px]">
              <Text className="mb-[16px] text-[16px] leading-[24px] text-gray-700">
                Hi {firstName},
              </Text>
              <Text className="mb-[16px] text-[16px] leading-[24px] text-gray-700">
                Thank you for signing up! To complete your account setup and ensure the security of
                your account, please verify your email address by clicking the button below.
              </Text>
              <Text className="mb-[24px] text-[16px] leading-[24px] text-gray-700">
                Email to verify: <strong>{userEmail}</strong>
              </Text>
            </Section>

            {/* CTA Button */}
            <Section className="mb-[32px] text-center">
              <Button
                href={verificationUrl}
                className="box-border inline-block rounded-[6px] bg-blue-600 px-[32px] py-[12px] text-[16px] font-medium text-white no-underline"
              >
                Verify Email Address
              </Button>
            </Section>

            {/* Alternative Link */}
            <Section className="mb-[32px]">
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                If the button above doesn&apos;t work, you can also verify your email by copying and
                pasting this link into your browser:
              </Text>
              <Link
                href={verificationUrl}
                className="text-[14px] break-all text-blue-600 underline"
              >
                {verificationUrl}
              </Link>
            </Section>

            {/* Security Notice */}
            <Section className="mb-[24px] border-t border-gray-200 pt-[24px]">
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                <strong>Security Notice:</strong>
              </Text>
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                • This verification link will expire in 1 hour
              </Text>
              <Text className="mb-[8px] text-[14px] leading-[20px] text-gray-600">
                • If you didn&apos;t create an account, you can safely ignore this email
              </Text>
              <Text className="text-[14px] leading-[20px] text-gray-600">
                • Never share this verification link with others
              </Text>
            </Section>

            {/* Footer */}
            <Section className="border-t border-gray-200 pt-[24px]">
              <Text className="m-0 mb-[8px] text-[12px] leading-[16px] text-gray-500">
                This email was sent to {userEmail}. If you have any questions, please contact our
                support team.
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

EmailVerification.PreviewProps = {
  userEmail: 'tover7563@gmail.com',
  verificationUrl: 'https://example.com/verify?token=abc123xyz789',
  firstName: 'John',
};

export default EmailVerification;
