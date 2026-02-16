import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

config({ path: '.env' });

export default defineConfig({
  schema: './src/db/lists-schema.ts',
  out: './src/db/lists-migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.BLIVZLIST_DATABASE_URL!,
  },
  verbose: true,
  strict: true,
});
