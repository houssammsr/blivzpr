import { config } from 'dotenv';
import { drizzle } from 'drizzle-orm/neon-http';
import { schema as coreSchema } from './schema';

config({ path: '.env' });

export const db = drizzle({
  connection: process.env.DATABASE_URL!,
  schema: coreSchema,
});
