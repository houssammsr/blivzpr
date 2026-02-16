'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

import { deleteHttpApiConnection, type HttpApiConnectionPublic } from '@/lib/connections/http-api-connection-actions';

export function HttpApiConnectionList({ connections }: { connections: HttpApiConnectionPublic[] }) {
  const router = useRouter();

  const onDelete = async (id: string) => {
    const result = await deleteHttpApiConnection(id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Connection deleted');
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">HTTP API Connections</h2>
          <p className="text-sm text-muted-foreground">Saved connections used for HTTP API enrichment.</p>
        </div>
        <Link href="/settings/connections/new">
          <Button>Create connection</Button>
        </Link>
      </div>

      {connections.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No connections yet</CardTitle>
            <CardDescription>Create one to reuse auth + allowed hosts.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {connections.map(c => (
            <Card key={c.id} className="overflow-hidden">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{c.name}</CardTitle>
                    <CardDescription className="mt-1">
                      <span className="font-mono text-xs">{c.id}</span>
                    </CardDescription>
                  </div>
                  <Badge variant="outline">{c.authType}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="text-sm">
                  <div className="text-muted-foreground">Allowed hosts</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(c.allowedHosts || []).slice(0, 6).map(h => (
                      <span key={h} className="rounded bg-muted px-2 py-0.5 text-xs font-mono">
                        {h}
                      </span>
                    ))}
                    {(c.allowedHosts || []).length > 6 ? (
                      <span className="rounded bg-muted px-2 py-0.5 text-xs">+{(c.allowedHosts || []).length - 6}</span>
                    ) : null}
                  </div>
                </div>

                <div className="flex gap-2">
                  <Link href={`/settings/connections/${c.id}`} className="flex-1">
                    <Button variant="outline" className="w-full">Edit</Button>
                  </Link>

                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive">Delete</Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete connection</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will remove the connection. Existing columns referencing it will no longer be able to inject auth.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => onDelete(c.id)}>
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
