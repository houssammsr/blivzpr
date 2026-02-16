/**
 * Integrations Module
 * 
 * Registry-driven integration system for third-party data enrichment providers.
 * Currently supports: Prospeo (Find Email, Verify Email, Domain Search, LinkedIn Email)
 */

// Registry exports
export {
  PROVIDERS,
  INTEGRATIONS,
  getAllIntegrations,
  getIntegration,
  getProvider,
  getIntegrationsByProvider,
  searchIntegrations,
  getIntegrationsGroupedByProvider,
  getAllTags,
  type IntegrationInputType,
  type IntegrationInput,
  type IntegrationOutput,
  type IntegrationProvider,
  type IntegrationDefinition,
} from './registry';

// Connection actions exports
export {
  listIntegrationConnections,
  listIntegrationConnectionsByProvider,
  getIntegrationConnection,
  createIntegrationConnection,
  updateIntegrationConnection,
  deleteIntegrationConnection,
  type IntegrationConnectionPublic,
  type CreateIntegrationConnectionInput,
  type UpdateIntegrationConnectionInput,
} from './connection-actions';

// Column actions exports
export {
  createIntegrationColumn,
  type IntegrationInputMapping,
  type IntegrationColumnConfig,
} from './column-actions';
