'use server';

import { listsDb } from '@/db/lists-drizzle';
import { integrationRequests } from '@/db/schema';
import { requireUser } from '@/app/data/user/require-user';
import { eq } from 'drizzle-orm';

/**
 * Create a new integration request
 */
export async function createIntegrationRequest(
  integrationName: string,
  description?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireUser();

    if (!integrationName?.trim()) {
      return { success: false, error: 'Integration name is required' };
    }

    await listsDb.insert(integrationRequests).values({
      userId: user.id,
      integrationName: integrationName.trim(),
      description: description?.trim() || null,
      status: 'pending',
    });

    return { success: true };
  } catch (error) {
    console.error('Failed to create integration request:', error);
    return { success: false, error: 'Failed to submit request' };
  }
}

/**
 * Get all integration requests for the current user
 */
export async function getUserIntegrationRequests() {
  try {
    const user = await requireUser();

    const requests = await listsDb
      .select()
      .from(integrationRequests)
      .where(eq(integrationRequests.userId, user.id))
      .orderBy(integrationRequests.createdAt);

    return requests;
  } catch (error) {
    console.error('Failed to fetch integration requests:', error);
    return [];
  }
}
