import { config } from 'dotenv';
import { drizzle } from 'drizzle-orm/neon-http';
import { listsSchema } from './lists-schema';

config({ path: '.env' });

export const listsDb = drizzle({
  connection: process.env.BLIVZLIST_DATABASE_URL!,
  schema: listsSchema,
});
