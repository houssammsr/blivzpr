import { getUserLists } from '@/app/data/lists/lists';
import { UploadCsvWrapper } from '@/components/lists/upload-csv-wrapper';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Upload, FileSpreadsheet, Calendar } from 'lucide-react';
import Link from 'next/link';

export default async function ListsPage() {
  const lists = await getUserLists();

  return (
    <div className="container mx-auto space-y-6 py-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Data Lists</h1>
          <p className="text-muted-foreground">Upload and manage your CSV data</p>
        </div>
        <UploadCsvWrapper>
          <Button>
            <Upload className="mr-2 h-4 w-4" />
            Upload CSV
          </Button>
        </UploadCsvWrapper>
      </div>

      {/* Lists Grid */}
      {lists.length === 0 ? (
        <div className="flex min-h-[400px] flex-col items-center justify-center space-y-4 text-center">
          <FileSpreadsheet className="text-muted-foreground h-12 w-12" />
          <div className="space-y-2">
            <h3 className="text-lg font-medium">No data lists yet</h3>
            <p className="text-muted-foreground max-w-sm">
              Upload your first CSV file to get started with data management
            </p>
          </div>
          <UploadCsvWrapper>
            <Button>
              <Upload className="mr-2 h-4 w-4" />
              Upload CSV
            </Button>
          </UploadCsvWrapper>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {lists.map(list => (
            <Card key={list.id} className="flex h-[320px] flex-col transition-shadow hover:shadow-md">
              <CardHeader>
                <div className="space-y-1">
                  <CardTitle className="line-clamp-2 text-lg" title={list.name}>{list.name}</CardTitle>
                  <CardDescription>{list.columns.length} columns</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col space-y-4">
                <div className="text-muted-foreground flex items-center justify-between text-sm">
                  <div className="flex items-center gap-1">
                    <Calendar className="h-4 w-4" />
                    {list.updatedAt.getTime() !== list.createdAt.getTime()
                      ? `Updated ${list.updatedAt.toLocaleDateString()}`
                      : `Created ${list.createdAt.toLocaleDateString()}`}
                  </div>
                </div>

                <div className="flex-1 space-y-2">
                  <p className="text-sm font-medium">Columns:</p>
                  <div className="flex flex-wrap gap-1">
                    {list.columns.slice(0, 3).map(column => (
                      <Badge key={column.id} variant="outline" className="max-w-[150px] truncate text-xs" title={column.name}>
                        {column.name}
                      </Badge>
                    ))}
                    {list.columns.length > 3 && (
                      <Badge variant="outline" className="text-xs">
                        +{list.columns.length - 3} more
                      </Badge>
                    )}
                  </div>
                </div>

                <Button asChild variant="secondary" className="w-full">
                  <Link href={`/lists/${list.id}`}>Go to List</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
