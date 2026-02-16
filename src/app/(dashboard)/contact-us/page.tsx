import { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Mail } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Contact Us | Apscrape',
  description: 'Contact our support team',
};

export default async function ContactUsPage() {
  const authSession = await auth.api.getSession({
    headers: await headers(),
  });
  if (!authSession) {
    redirect('/login');
  }

  return (
    <div className="container mx-auto py-8 pt-0">
      <div className="mb-8">
        <h1 className="mb-2 text-3xl font-bold">Contact Us</h1>
        <p className="text-muted-foreground">
          We&apos;re here to help! Reach out to our team with any questions or feedback.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Email Support</CardTitle>
            <CardDescription>
              Send us an email and we&apos;ll get back to you as soon as possible
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col space-y-4">
            <div className="flex items-center gap-2">
              <Mail className="text-primary h-5 w-5" />
              <span className="font-medium">mhoussam@blypt.com</span>
            </div>
            <Button asChild className="w-full sm:w-auto" variant="outline">
              <a href="mailto:mhoussam@blypt.com" target="_blank" rel="noopener noreferrer">
                Send Email
              </a>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Response Time</CardTitle>
            <CardDescription>Our typical response times</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              <li className="flex items-center justify-between">
                <span>General Inquiries</span>
                <span className="text-muted-foreground">24 hours</span>
              </li>
              <li className="flex items-center justify-between">
                <span>Technical Support</span>
                <span className="text-muted-foreground">Couple of hours</span>
              </li>
              <li className="flex items-center justify-between">
                <span>Urgent Issues</span>
                <span className="text-muted-foreground">1 hour</span>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
