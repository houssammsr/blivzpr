import { cache } from 'react';
import 'server-only';
import { listsDb } from '@/db/lists-drizzle';
import { user_api_keys } from '@/db/schema';
import { requireUser } from '../user/require-user';
import { eq, and } from 'drizzle-orm';
import { decrypt } from '@/lib/encryption';

/**
 * Get a user's API key for a specific service
 */
export const getUserApiKey = cache(async (serviceName: string): Promise<string | null> => {
  const user = await requireUser();

  try {
    const [apiKey] = await listsDb
      .select()
      .from(user_api_keys)
      .where(and(eq(user_api_keys.userId, user.id), eq(user_api_keys.serviceName, serviceName)))
      .limit(1);

    if (!apiKey) {
      return null;
    }

    // Decrypt the API key
    return decrypt(apiKey.encryptedApiKey, apiKey.iv, apiKey.tag);
  } catch (error) {
    console.error(`Failed to retrieve API key for ${serviceName}:`, error);
    return null;
  }
});

/**
 * Get all services that the user has configured API keys for
 */
export const getUserConfiguredServices = cache(async () => {
  const user = await requireUser();

  try {
    const apiKeys = await listsDb
      .select({ serviceName: user_api_keys.serviceName })
      .from(user_api_keys)
      .where(eq(user_api_keys.userId, user.id));

    return apiKeys.map(key => key.serviceName);
  } catch (error) {
    console.error('Failed to retrieve configured services:', error);
    return [];
  }
});
