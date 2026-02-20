import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer, admin } from 'better-auth/plugins';
import { db } from '@/db/drizzle';
import { schema } from '@/db/schema';
import { listsDb } from '@/db/lists-drizzle';
import { user_credits } from '@/db/lists-schema';
import { nextCookies } from 'better-auth/next-js';
import { sendVerificationEmail, sendPasswordResetEmail } from './email/actions';
import { ac, adminRole } from './auth/permissions';

// Trial credits configuration
const TRIAL_CREDITS_AMOUNT = 1000;
const TRIAL_CREDITS_DURATION_DAYS = 14; // 2 weeks

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema,
  }),
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // Grant trial credits to new users
          try {
            const expiresAt = new Date();
            expiresAt.setDate(expiresAt.getDate() + TRIAL_CREDITS_DURATION_DAYS);

            await listsDb.insert(user_credits).values({
              userId: user.id,
              balance: '0',
              trialBalance: String(TRIAL_CREDITS_AMOUNT),
              trialExpiresAt: expiresAt,
              updatedAt: new Date(),
            });

            console.log(`Granted ${TRIAL_CREDITS_AMOUNT} trial credits to new user ${user.id}, expires ${expiresAt.toISOString()}`);
          } catch (error) {
            console.error('Failed to grant trial credits to new user:', error);
          }
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    resetPasswordTokenExpiresIn: 60 * 60, // 1 hour
    sendResetPassword: async ({ user, url, token: _token }, _request) => {
      const link = new URL(url);
      link.searchParams.set('callbackURL', '/reset-password');

      const firstName = user.name ? user.name.split(' ')[0] : undefined;

      await sendPasswordResetEmail(user.email, link.toString(), firstName);
      return;
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    expiresIn: 60 * 60, // 1 hour
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url, token: _token }, _request) => {
      const link = new URL(url);
      link.searchParams.set('callbackURL', '/verify');

      const firstName = user.name ? user.name.split(' ')[0] : undefined;

      await sendVerificationEmail(user.email, link.toString(), firstName);
      return;
    },
  },
  account: {
    accountLinking: {
      enabled: true,
    },
  },
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    },
  },
  plugins: [
    bearer(), // Enable bearer token authentication for AWS Lambda integration
    nextCookies(),
    admin({
      defaultRole: 'user',
      adminRoles: ['admin'],
      ac,
      roles: {
        admin: adminRole,
      },
    }),
  ],
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5, // 5 minutes
    },

  },
  // Cookie configuration for subdomain sharing
  advanced: {
    crossSubDomainCookies: {
      enabled: !!process.env.COOKIE_DOMAIN,
      domain: process.env.COOKIE_DOMAIN,
    },
    useSecureCookies: process.env.NODE_ENV === 'production',
  },
  trustedOrigins: process.env.TRUSTED_ORIGINS
    ? process.env.TRUSTED_ORIGINS.split(',')
    : ["http://localhost:3000"],
});

export type ErrorCode = keyof typeof auth.$ERROR_CODES | 'UNKNOWN';
