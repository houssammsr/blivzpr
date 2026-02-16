'use server';

import { listsDb } from '@/db/lists-drizzle';
import { featureRequests } from '@/db/schema';
import { auth } from './auth';
import { headers } from 'next/headers';

export async function submitFeatureRequest(description: string) {
  try {
    // Get authenticated user
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session?.user) {
      return { success: false, error: 'You must be logged in to submit a feature request' };
    }

    // Validate description
    if (!description || description.trim().length === 0) {
      return { success: false, error: 'Feature description is required' };
    }

    if (description.trim().length < 10) {
      return { success: false, error: 'Please provide a more detailed description (at least 10 characters)' };
    }

    // Insert feature request
    await listsDb.insert(featureRequests).values({
      userId: session.user.id,
      description: description.trim(),
    });

    return { success: true };
  } catch (error) {
    console.error('Failed to submit feature request:', error);
    return { success: false, error: 'Failed to submit feature request. Please try again.' };
  }
}
