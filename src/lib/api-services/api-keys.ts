'use server';

import { encrypt } from '@/lib/encryption';
import { listsDb } from '@/db/lists-drizzle';
import { user_api_keys } from '@/db/schema';
import { requireUser } from '../../app/data/user/require-user';
import { eq, and } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { AVAILABLE_SERVICES } from './api-services';

/**
 * Set or update an API key for a service
 */
export async function setApiKey(serviceName: string, apiKey: string) {
  const user = await requireUser();

  try {
    // Validate service name
    if (!AVAILABLE_SERVICES.find(s => s.name === serviceName)) {
      throw new Error(`Invalid service: ${serviceName}`);
    }

    // Trim and validate API key
    const trimmedApiKey = apiKey.trim();
    if (!trimmedApiKey) {
      throw new Error('API key cannot be empty');
    }

    // Encrypt the API key
    const { encryptedData, iv, tag } = encrypt(trimmedApiKey);

    // Check if the user already has an API key for this service
    const existingKey = await listsDb
      .select({ id: user_api_keys.id })
      .from(user_api_keys)
      .where(and(eq(user_api_keys.userId, user.id), eq(user_api_keys.serviceName, serviceName)))
      .limit(1);

    if (existingKey.length > 0) {
      // Update the existing key
      await listsDb
        .update(user_api_keys)
        .set({
          encryptedApiKey: encryptedData,
          iv,
          tag,
          updatedAt: new Date(),
        })
        .where(eq(user_api_keys.id, existingKey[0].id));
    } else {
      // Create a new API key record
      await listsDb.insert(user_api_keys).values({
        userId: user.id,
        serviceName,
        encryptedApiKey: encryptedData,
        iv,
        tag,
      });
    }

    // Revalidate the API settings page
    revalidatePath('/settings/api-keys');

    return { success: true, message: `${serviceName} API key saved successfully` };
  } catch (error: Error | unknown) {
    console.error(`Error setting API key for ${serviceName}:`, error);
    return {
      success: false,
      message: error instanceof Error ? error.message : `Failed to save ${serviceName} API key`,
    };
  }
}

/**
 * Delete an API key for a service
 */
export async function deleteApiKey(serviceName: string) {
  const user = await requireUser();

  try {
    // Validate service name
    if (!AVAILABLE_SERVICES.find(s => s.name === serviceName)) {
      throw new Error(`Invalid service: ${serviceName}`);
    }

    // Delete the API key
    await listsDb
      .delete(user_api_keys)
      .where(and(eq(user_api_keys.userId, user.id), eq(user_api_keys.serviceName, serviceName)));

    // Revalidate the API settings page
    revalidatePath('/settings/api-keys');

    return { success: true, message: `${serviceName} API key removed successfully` };
  } catch (error: Error | unknown) {
    console.error(`Error deleting API key for ${serviceName}:`, error);
    return {
      success: false,
      message: error instanceof Error ? error.message : `Failed to delete ${serviceName} API key`,
    };
  }
}

/**
 * Check if a user has an API key set for a specific service
 * Returns true if the key exists, false otherwise
 */
export async function hasApiKey(serviceName: string): Promise<boolean> {
  const user = await requireUser();

  try {
    const existingKey = await listsDb
      .select({ id: user_api_keys.id })
      .from(user_api_keys)
      .where(and(eq(user_api_keys.userId, user.id), eq(user_api_keys.serviceName, serviceName)))
      .limit(1);

    return existingKey.length > 0;
  } catch (error) {
    console.error(`Error checking API key for ${serviceName}:`, error);
    return false;
  }
}
