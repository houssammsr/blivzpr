import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { listsDb } from '@/db/lists-drizzle';
import { hostReviewRequests, integrationRequests, featureRequests } from '@/db/schema';
import { desc } from 'drizzle-orm';
import { AdminDashboard } from '@/components/admin/admin-dashboard';

export default async function AdminPage() {
  // Server-side session check (defense in depth - middleware also checks)
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect('/login');
  }

  // Double-check admin role server-side
  if (session.user.role !== 'admin') {
    redirect('/lists');
  }

  // Fetch admin data
  const [hostReqs, integrationReqs, featureReqs] = await Promise.all([
    listsDb
      .select()
      .from(hostReviewRequests)
      .orderBy(desc(hostReviewRequests.createdAt))
      .limit(50),
    listsDb
      .select()
      .from(integrationRequests)
      .orderBy(desc(integrationRequests.createdAt))
      .limit(50),
    listsDb
      .select()
      .from(featureRequests)
      .orderBy(desc(featureRequests.createdAt))
      .limit(100),
  ]);

  return (
    <div className="container mx-auto py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Admin Dashboard</h1>
          <p className="text-muted-foreground">
            Manage feature access requests and review submissions
          </p>
        </div>
      </div>

      <AdminDashboard
        hostReviewRequests={hostReqs}
        integrationRequests={integrationReqs}
        featureRequests={featureReqs}
      />
    </div>
  );
}
