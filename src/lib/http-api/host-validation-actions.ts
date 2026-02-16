'use server';

import { listsDb } from '@/db/lists-drizzle';
import { hostReviewRequests } from '@/db/schema';
import { requireUser } from '@/app/data/user/require-user';
import { eq, and } from 'drizzle-orm';
import {
  isHostInGlobalAllowlist,
  isHostAllowedByPatterns,
  extractHostFromUrl,
} from './global-allowlist';

export type HostValidationResult =
  | { valid: true }
  | { valid: false; reason: 'connection_host_mismatch'; host: string; connectionAllowedHosts: string[] }
  | { valid: false; reason: 'not_in_global_allowlist'; host: string; endpoint: string };

/**
 * Validate an endpoint URL against connection's allowed hosts and global allowlist.
 * 
 * Validation order:
 * 1. If connection has allowedHosts, check if endpoint host matches them
 * 2. Check if endpoint host is in global allowlist
 */
export async function validateEndpointHost(
  urlTemplate: string,
  connectionAllowedHosts: string[] | null | undefined
): Promise<HostValidationResult> {
  const host = extractHostFromUrl(urlTemplate);

  if (!host) {
    // Can't validate yet (URL has too many template vars), allow for now
    return { valid: true };
  }

  // Step 1: Check connection's allowed hosts (if provided)
  if (connectionAllowedHosts && connectionAllowedHosts.length > 0) {
    if (!isHostAllowedByPatterns(host, connectionAllowedHosts)) {
      return {
        valid: false,
        reason: 'connection_host_mismatch',
        host,
        connectionAllowedHosts,
      };
    }
  }

  // Step 2: Check global allowlist
  if (!isHostInGlobalAllowlist(host)) {
    return {
      valid: false,
      reason: 'not_in_global_allowlist',
      host,
      endpoint: urlTemplate,
    };
  }

  return { valid: true };
}

export type SubmitHostReviewResult =
  | { success: true; requestId: string }
  | { success: false; error: string };

/**
 * Submit a request to review and allow a new API host.
 */
export async function submitHostReviewRequest(
  host: string,
  fullEndpoint: string
): Promise<SubmitHostReviewResult> {
  const user = await requireUser();

  if (!user) {
    return { success: false, error: 'You must be signed in' };
  }

  try {
    // Check if there's already a pending request for this host from this user
    const existing = await listsDb
      .select()
      .from(hostReviewRequests)
      .where(
        and(
          eq(hostReviewRequests.userId, user.id),
          eq(hostReviewRequests.host, host),
          eq(hostReviewRequests.status, 'pending')
        )
      )
      .limit(1);

    if (existing.length > 0) {
      return {
        success: true,
        requestId: existing[0].id,
      };
    }

    // Create new review request
    const [request] = await listsDb
      .insert(hostReviewRequests)
      .values({
        userId: user.id,
        host,
        fullEndpoint,
        status: 'pending',
      })
      .returning();

    return {
      success: true,
      requestId: request.id,
    };
  } catch (error) {
    console.error('Failed to submit host review request:', error);
    return {
      success: false,
      error: 'Failed to submit request. Please try again.',
    };
  }
}

/**
 * Check if a host has been approved (for future use when checking approved hosts).
 */
export async function isHostApproved(host: string): Promise<boolean> {
  const approved = await listsDb
    .select()
    .from(hostReviewRequests)
    .where(
      and(
        eq(hostReviewRequests.host, host),
        eq(hostReviewRequests.status, 'approved')
      )
    )
    .limit(1);

  return approved.length > 0;
}
