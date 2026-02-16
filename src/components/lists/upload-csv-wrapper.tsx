'use client';

import { useRouter } from 'next/navigation';
import { UploadCsvDialog } from './upload-csv-dialog';

interface UploadCsvWrapperProps {
  children?: React.ReactNode;
}

export function UploadCsvWrapper({ children }: UploadCsvWrapperProps) {
  const router = useRouter();

  const handleUploadSuccess = (listId: string) => {
    router.push(`/lists/${listId}`);
    router.refresh(); // Refresh to show the new list
  };

  return <UploadCsvDialog onSuccess={handleUploadSuccess}>{children}</UploadCsvDialog>;
}
