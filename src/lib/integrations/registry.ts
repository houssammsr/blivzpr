/**
 * Integration Registry - Defines all available integrations (providers + actions)
 * 
 * This registry is the single source of truth for integration definitions.
 * To add a new integration:
 * 1. Add the provider to PROVIDERS if it doesn't exist
 * 2. Add the integration definition to INTEGRATIONS
 * 3. Implement the corresponding handler in the AWS worker
 */

// ============================================================================
// Types
// ============================================================================

export type IntegrationInputType = 'string' | 'email' | 'url' | 'number' | 'template_select' | 'folder_select' | 'template_string';

export interface IntegrationInput {
  key: string;
  label: string;
  description?: string;
  required: boolean;
  type: IntegrationInputType;
  placeholder?: string;
}

export interface IntegrationOutput {
  primaryField: string; // The main field to display (e.g., "email")
  storeMode: 'primary_only' | 'full_object'; // How to store the result
}

export interface IntegrationProvider {
  key: string;
  name: string;
  description: string;
  website: string;
  logo?: string; // URL or path to logo
  authType: 'api_key' | 'oauth'; // Auth method
  authLabel: string; // e.g., "API Key", "Access Token", "Google Account"
  oauthScopes?: string[]; // Required OAuth scopes (if authType is oauth)
}

export interface IntegrationDefinition {
  key: string; // Unique key: "provider.action" (e.g., "prospeo.find_email")
  providerKey: string;
  actionKey: string;
  name: string; // Display name (e.g., "Find Email")
  description: string;
  tags: string[]; // For search (e.g., ["email finder", "enrichment", "prospeo"])
  inputs: IntegrationInput[];
  output: IntegrationOutput;
  // API configuration (used by AWS worker)
  endpoint: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    url: string; // The actual API endpoint
    authHeader: string; // Header name for API key (e.g., "X-KEY")
  };
  // Rate limiting info (for UI display)
  rateLimit?: {
    requestsPerSecond?: number;
    requestsPerMinute?: number;
  };
  // Credit cost (if applicable)
  creditCost?: number;
  // Dynamic inputs (placeholders extracted from template at runtime)
  dynamicInputs?: boolean;
}

// ============================================================================
// Providers
// ============================================================================

export const PROVIDERS: Record<string, IntegrationProvider> = {
  prospeo: {
    key: 'prospeo',
    name: 'Prospeo',
    description: 'B2B email finder and verification platform',
    website: 'https://prospeo.io',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  zerobounce: {
    key: 'zerobounce',
    name: 'ZeroBounce',
    description: 'Email validation and deliverability platform',
    website: 'https://zerobounce.net',
    authType: 'api_key',
    authLabel: 'API Key',
  },
  google_slides: {
    key: 'google_slides',
    name: 'Google Slides',
    description: 'Create personalized presentations at scale',
    website: 'https://slides.google.com',
    logo: '/integrations/google-slides.svg',
    authType: 'oauth',
    authLabel: 'Google Account',
    oauthScopes: [
      'https://www.googleapis.com/auth/presentations',
      'https://www.googleapis.com/auth/drive.file',
    ],
  },
};

// ============================================================================
// Integrations
// ============================================================================

export const INTEGRATIONS: IntegrationDefinition[] = [
  // Prospeo - Find Email
  {
    key: 'prospeo.find_email',
    providerKey: 'prospeo',
    actionKey: 'find_email',
    name: 'Find Email',
    description: 'Find a professional email address using full name and company domain',
    tags: ['email finder', 'email lookup', 'prospecting', 'enrichment', 'prospeo'],
    inputs: [
      {
        key: 'full_name',
        label: 'Full Name',
        description: 'The full name of the person',
        required: true,
        type: 'string',
        placeholder: 'e.g., John Doe',
      },
      {
        key: 'company',
        label: 'Company Domain',
        description: 'The company domain (e.g., google.com)',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/email-finder',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 10,
    },
  },

  // Prospeo - Verify Email
  {
    key: 'prospeo.verify_email',
    providerKey: 'prospeo',
    actionKey: 'verify_email',
    name: 'Verify Email',
    description: 'Verify if an email address is valid and deliverable',
    tags: ['email verification', 'email validation', 'deliverability', 'prospeo'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to verify',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@google.com',
      },
    ],
    output: {
      primaryField: 'is_valid',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/email-verifier',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 10,
    },
  },

  // Prospeo - Domain Search
  {
    key: 'prospeo.domain_search',
    providerKey: 'prospeo',
    actionKey: 'domain_search',
    name: 'Domain Search',
    description: 'Find all email addresses associated with a company domain',
    tags: ['domain search', 'company emails', 'bulk email', 'prospeo'],
    inputs: [
      {
        key: 'domain',
        label: 'Company Domain',
        description: 'The company domain to search',
        required: true,
        type: 'string',
        placeholder: 'e.g., google.com',
      },
    ],
    output: {
      primaryField: 'emails',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/domain-search',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
  },

  // Prospeo - LinkedIn Email Finder
  {
    key: 'prospeo.linkedin_email',
    providerKey: 'prospeo',
    actionKey: 'linkedin_email',
    name: 'LinkedIn Email Finder',
    description: 'Find email address from a LinkedIn profile URL',
    tags: ['linkedin', 'email finder', 'social', 'prospeo'],
    inputs: [
      {
        key: 'linkedin_url',
        label: 'LinkedIn URL',
        description: 'The LinkedIn profile URL',
        required: true,
        type: 'url',
        placeholder: 'e.g., https://linkedin.com/in/johndoe',
      },
    ],
    output: {
      primaryField: 'email',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'https://api.prospeo.io/linkedin-email-finder',
      authHeader: 'X-KEY',
    },
    rateLimit: {
      requestsPerSecond: 5,
    },
  },

  // ============================================================================
  // ZeroBounce Integrations
  // ============================================================================

  // ZeroBounce - Validate Email
  {
    key: 'zerobounce.validate_email',
    providerKey: 'zerobounce',
    actionKey: 'validate_email',
    name: 'Validate Email',
    description: 'Validate an email address and get detailed deliverability information',
    tags: ['email validation', 'email verification', 'deliverability', 'zerobounce', 'bounce'],
    inputs: [
      {
        key: 'email',
        label: 'Email Address',
        description: 'The email address to validate',
        required: true,
        type: 'email',
        placeholder: 'e.g., john@example.com',
      },
    ],
    output: {
      primaryField: 'status',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'GET',
      url: 'https://api.zerobounce.net/v2/validate',
      authHeader: 'api_key', // ZeroBounce uses query param auth
    },
    rateLimit: {
      requestsPerSecond: 8000, // 80,000 per 10 seconds
    },
  },

  // ============================================================================
  // Google Slides Integrations
  // ============================================================================

  // Google Slides - Create Presentation
  {
    key: 'google_slides.create_presentation',
    providerKey: 'google_slides',
    actionKey: 'create_presentation',
    name: 'Create Presentation',
    description: 'Create a personalized Google Slides presentation from a template',
    tags: ['google slides', 'presentation', 'slides', 'deck', 'personalization', 'sales deck', 'google'],
    inputs: [
      {
        key: '_template_id',
        label: 'Template Presentation',
        description: 'Select a Google Slides template from your account',
        required: true,
        type: 'template_select',
        placeholder: 'Choose a template...',
      },
      {
        key: '_folder_id',
        label: 'Output Folder',
        description: 'Folder to save the new presentation (optional)',
        required: false,
        type: 'folder_select',
        placeholder: 'Choose a folder...',
      },
      {
        key: '_title',
        label: 'Presentation Title',
        description: 'Title for the new presentation (supports {{column}} references)',
        required: true,
        type: 'template_string',
        placeholder: '{{company_name}} - Sales Deck',
      },
    ],
    output: {
      primaryField: 'presentation_url',
      storeMode: 'full_object',
    },
    endpoint: {
      method: 'POST',
      url: 'google_slides_api', // Special marker for Google Slides API
      authHeader: 'oauth',
    },
    dynamicInputs: true, // Placeholders are extracted from template at runtime
  },
];

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get all integrations
 */
export function getAllIntegrations(): IntegrationDefinition[] {
  return INTEGRATIONS;
}

/**
 * Get integration by key
 */
export function getIntegration(key: string): IntegrationDefinition | undefined {
  return INTEGRATIONS.find(i => i.key === key);
}

/**
 * Get provider by key
 */
export function getProvider(key: string): IntegrationProvider | undefined {
  return PROVIDERS[key];
}

/**
 * Get all integrations for a provider
 */
export function getIntegrationsByProvider(providerKey: string): IntegrationDefinition[] {
  return INTEGRATIONS.filter(i => i.providerKey === providerKey);
}

/**
 * Search integrations by query (searches name, description, tags, and provider name)
 */
export function searchIntegrations(query: string): IntegrationDefinition[] {
  if (!query.trim()) {
    return INTEGRATIONS;
  }

  const lowerQuery = query.toLowerCase().trim();

  return INTEGRATIONS.filter(integration => {
    const provider = PROVIDERS[integration.providerKey];
    
    // Search in integration name
    if (integration.name.toLowerCase().includes(lowerQuery)) return true;
    
    // Search in integration description
    if (integration.description.toLowerCase().includes(lowerQuery)) return true;
    
    // Search in tags
    if (integration.tags.some(tag => tag.toLowerCase().includes(lowerQuery))) return true;
    
    // Search in provider name
    if (provider?.name.toLowerCase().includes(lowerQuery)) return true;
    
    // Search in action key
    if (integration.actionKey.toLowerCase().includes(lowerQuery)) return true;
    
    return false;
  });
}

/**
 * Group integrations by provider
 */
export function getIntegrationsGroupedByProvider(): Record<string, IntegrationDefinition[]> {
  const grouped: Record<string, IntegrationDefinition[]> = {};
  
  for (const integration of INTEGRATIONS) {
    if (!grouped[integration.providerKey]) {
      grouped[integration.providerKey] = [];
    }
    grouped[integration.providerKey].push(integration);
  }
  
  return grouped;
}

/**
 * Get unique tags from all integrations
 */
export function getAllTags(): string[] {
  const tagSet = new Set<string>();
  for (const integration of INTEGRATIONS) {
    for (const tag of integration.tags) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).sort();
}
