import { notFound } from 'next/navigation';
import { getListById } from '@/app/data/lists/lists';
import { requireUser } from '@/app/data/user/require-user';
import { ListDataGrid } from '@/components/lists/list-data-grid';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { ModeToggle } from '@/components/theme-toggle';
import { FeatureRequestDialog } from '@/components/feature-request-dialog';

interface ListDetailPageProps {
  params: Promise<{
    listId: string;
  }>;
}

export default async function ListDetailPage({ params }: ListDetailPageProps) {
  // Ensure user is authenticated
  await requireUser();

  const { listId } = await params;

  // Fetch the list data
  const listData = await getListById(listId);

  if (!listData) {
    notFound();
  }

  return (
    <div className="bg-background min-h-screen">
      {/* Header */}
      <header className="bg-background/95 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50 border-b backdrop-blur">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-4">
            <Link href="/lists">
              <Button variant="ghost" size="sm" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Back to Lists
              </Button>
            </Link>

            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <Link href="/lists" className="text-muted-foreground hover:text-foreground">
                    Lists
                  </Link>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{listData.name}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex items-center gap-2">
            <FeatureRequestDialog />
            <ModeToggle />
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="container mx-auto p-4">
        <div className="mb-0">
          <p className="text-muted-foreground">
            {listData.rows.length} rows • {listData.columns.length} columns • Created{' '}
            {listData.createdAt.toLocaleDateString()}
          </p>
        </div>

        {/* Data Grid */}
        <div className="h-[calc(100vh-120px)]">
          <ListDataGrid listData={listData} />
        </div>
      </main>
    </div>
  );
}
