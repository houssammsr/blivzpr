'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Eye } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface HostReviewRequest {
  id: string;
  userId: string;
  host: string;
  fullEndpoint: string;
  status: string;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  notes: string | null;
  createdAt: Date;
}

interface IntegrationRequest {
  id: string;
  userId: string;
  integrationName: string;
  description: string | null;
  status: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface FeatureRequest {
  id: string;
  userId: string;
  description: string;
  status: string;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface AdminDashboardProps {
  hostReviewRequests: HostReviewRequest[];
  integrationRequests: IntegrationRequest[];
  featureRequests: FeatureRequest[];
}

export function AdminDashboard({
  hostReviewRequests: initialHostReviewRequests,
  integrationRequests: initialIntegrationRequests,
  featureRequests: initialFeatureRequests,
}: AdminDashboardProps) {
  const [hostReviewRequests, setHostReviewRequests] = useState(initialHostReviewRequests);
  const [integrationRequests, setIntegrationRequests] = useState(initialIntegrationRequests);
  const [featureRequests, setFeatureRequests] = useState(initialFeatureRequests);
  const [selectedRequest, setSelectedRequest] = useState<HostReviewRequest | IntegrationRequest | FeatureRequest | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'approved':
        return <Badge className="bg-green-500">Approved</Badge>;
      case 'rejected':
        return <Badge variant="destructive">Rejected</Badge>;
      default:
        return <Badge variant="secondary">Pending</Badge>;
    }
  };

  const pendingHostCount = hostReviewRequests.filter(r => r.status === 'pending').length;
  const pendingIntegrationCount = integrationRequests.filter(r => r.status === 'pending').length;
  const pendingFeatureCount = featureRequests.filter(r => r.status === 'pending').length;

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Host Review Requests</CardDescription>
            <CardTitle className="text-2xl">{hostReviewRequests.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {pendingHostCount} pending
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Integration Requests</CardDescription>
            <CardTitle className="text-2xl">{integrationRequests.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {pendingIntegrationCount} pending
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Feature Requests</CardDescription>
            <CardTitle className="text-2xl">{featureRequests.length}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {pendingFeatureCount} pending
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="host-review" className="space-y-4">
        <TabsList>
          <TabsTrigger value="host-review">
            Host Review {pendingHostCount > 0 && `(${pendingHostCount})`}
          </TabsTrigger>
          <TabsTrigger value="integration">
            Integrations {pendingIntegrationCount > 0 && `(${pendingIntegrationCount})`}
          </TabsTrigger>
          <TabsTrigger value="feature-requests">
            Features {pendingFeatureCount > 0 && `(${pendingFeatureCount})`}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="host-review">
          <Card>
            <CardHeader>
              <CardTitle>Host Review Requests</CardTitle>
              <CardDescription>
                Review requests for new API hosts in HTTP API feature
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Host</TableHead>
                    <TableHead>Full Endpoint</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {hostReviewRequests.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell className="font-mono text-sm">
                        {request.host}
                      </TableCell>
                      <TableCell className="max-w-[300px] truncate text-xs">
                        {request.fullEndpoint}
                      </TableCell>
                      <TableCell>{getStatusBadge(request.status)}</TableCell>
                      <TableCell>
                        {new Date(request.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSelectedRequest(request);
                            setDetailsOpen(true);
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {hostReviewRequests.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                        No host review requests yet
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integration">
          <Card>
            <CardHeader>
              <CardTitle>Integration Requests</CardTitle>
              <CardDescription>
                User requests for new integration providers
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Integration Name</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {integrationRequests.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell className="font-medium">
                        {request.integrationName}
                      </TableCell>
                      <TableCell className="max-w-[300px] truncate">
                        {request.description || '-'}
                      </TableCell>
                      <TableCell>{getStatusBadge(request.status)}</TableCell>
                      <TableCell>
                        {new Date(request.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSelectedRequest(request);
                            setDetailsOpen(true);
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {integrationRequests.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                        No integration requests yet
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="feature-requests">
          <Card>
            <CardHeader>
              <CardTitle>Feature Requests</CardTitle>
              <CardDescription>
                User-submitted feature requests from the application
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {featureRequests.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell className="max-w-[500px]">
                        <p className="line-clamp-2">{request.description}</p>
                      </TableCell>
                      <TableCell>{getStatusBadge(request.status)}</TableCell>
                      <TableCell>
                        {new Date(request.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSelectedRequest(request);
                            setDetailsOpen(true);
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {featureRequests.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                        No feature requests yet
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Details Dialog */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Request Details</DialogTitle>
            <DialogDescription>
              Full details of the selected request
            </DialogDescription>
          </DialogHeader>
          {selectedRequest && (
            <div className="space-y-4">
              {'host' in selectedRequest ? (
                // Host Review Request
                <>
                  <div>
                    <p className="text-sm font-medium">Host</p>
                    <p className="text-sm text-muted-foreground font-mono">{selectedRequest.host}</p>
                  </div>
                  <div>
                    <p className="text-sm font-medium">Full Endpoint</p>
                    <p className="text-sm text-muted-foreground text-xs break-all">{selectedRequest.fullEndpoint}</p>
                  </div>
                  {selectedRequest.notes && (
                    <div>
                      <p className="text-sm font-medium">Notes</p>
                      <p className="text-sm text-muted-foreground">{selectedRequest.notes}</p>
                    </div>
                  )}
                </>
              ) : 'integrationName' in selectedRequest ? (
                // Integration Request
                <>
                  <div>
                    <p className="text-sm font-medium">Integration Name</p>
                    <p className="text-sm text-muted-foreground">{selectedRequest.integrationName}</p>
                  </div>
                  {selectedRequest.description && (
                    <div>
                      <p className="text-sm font-medium">Description</p>
                      <p className="text-sm text-muted-foreground">{selectedRequest.description}</p>
                    </div>
                  )}
                  {selectedRequest.notes && (
                    <div>
                      <p className="text-sm font-medium">Notes</p>
                      <p className="text-sm text-muted-foreground">{selectedRequest.notes}</p>
                    </div>
                  )}
                </>
              ) : (
                // Feature Request
                <>
                  <div>
                    <p className="text-sm font-medium">Feature Description</p>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">{selectedRequest.description}</p>
                  </div>
                  {selectedRequest.notes && (
                    <div>
                      <p className="text-sm font-medium">Admin Notes</p>
                      <p className="text-sm text-muted-foreground">{selectedRequest.notes}</p>
                    </div>
                  )}
                </>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium">Status</p>
                  {getStatusBadge(selectedRequest.status)}
                </div>
                <div>
                  <p className="text-sm font-medium">Created</p>
                  <p className="text-sm text-muted-foreground">
                    {new Date(selectedRequest.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
