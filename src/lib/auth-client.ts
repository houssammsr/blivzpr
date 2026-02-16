import { createAuthClient } from 'better-auth/react';
import { adminClient } from 'better-auth/client/plugins';
import { ac, adminRole } from './auth/permissions';

const authClient = createAuthClient({
  /** The base URL of the server (optional if you're using the same domain) */
  baseURL: process.env.NEXT_PUBLIC_BASE_URL,
  fetchOptions: {
    onError: (ctx) => {
      console.error('[Auth] Request failed:', ctx.response.status, ctx.response.url);
    },
  },
  plugins: [
    adminClient({
      ac,
      roles: {
        admin: adminRole,
      },
    }),
  ],
});

export const { signIn, signUp, signOut, useSession, forgetPassword, resetPassword } = authClient;
export { authClient };
