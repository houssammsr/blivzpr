/**
 * Google Integrations Module
 * Exports all Google-related OAuth and integration utilities
 *
 * Note: oauth-service and slides-actions are NOT exported here to prevent Node.js libraries
 * from being bundled in client code. They contain 'use server' directives and should be
 * imported directly where needed.
 *
 * Server-only imports:
 * - import { getGoogleOAuthService } from '@/lib/integrations/google/oauth-service'
 * - import { listGooglePresentations } from '@/lib/integrations/google/slides-actions'
 */

export {
  getGoogleConnections,
  getGoogleConnection,
  revokeGoogleConnection,
  hasGoogleConnection,
  type GoogleConnectionSummary,
} from './connection-actions';
