'use client';

import { signOut } from '@/lib/auth-client';
import { clearBearerToken } from '@/lib/fetch-bearer-token';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Icons } from '../icons';

export default function SignOutButton() {
  const router = useRouter();
  const handleClick = async () => {
    clearBearerToken();
    await signOut({
      fetchOptions: {
        onSuccess: () => {
          toast.success('You have logged out. See you soon!');
          router.push('/login');
        },
      },
    });
  };

  return (
    <div onClick={handleClick} className="flex w-18 cursor-pointer items-center justify-between">
      <Icons.logOut />
      Log out
    </div>
  );
}
