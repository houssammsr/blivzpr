import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  jsonb,
} from 'drizzle-orm/pg-core';

// ==========================================
// Lists Database Schema
// Separate Neon serverless PostgreSQL database
// for blivzlist features (BLIVZLIST_DATABASE_URL)
// ==========================================

// Note: userId columns do NOT have FK references to user.id
// because users live in the main database. Referential integrity
// is enforced at the application level via auth session checks.

// ==========================================
// API Keys & Connections (4 tables)
// ==========================================

export const user_api_keys = pgTable('user_api_keys', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),
  serviceName: text('service_name').notNull(),
  encryptedApiKey: text('encrypted_api_key').notNull(),
  iv: text('iv').notNull(), // Initialization vector for AES-GCM
  tag: text('tag').notNull(), // Authentication tag for AES-GCM
  createdAt: timestamp('created_at').$defaultFn(() => /* @__PURE__ */ new Date()),
  updatedAt: timestamp('updated_at').$defaultFn(() => /* @__PURE__ */ new Date()),
});

export const httpApiConnections = pgTable('http_api_connections', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),
  name: text('name').notNull(), // User-facing label (e.g., "HubSpot Prod", "Stripe API")
  allowedHosts: jsonb('allowed_hosts').notNull(), // Array of allowed hosts (e.g., ["api.stripe.com", "*.hubapi.com"])
  authType: text('auth_type').notNull(), // 'bearer' | 'api_key_header' | 'api_key_query' | 'basic' | 'none'
  authHeaderName: text('auth_header_name'), // Header name for api_key_header (e.g., "X-API-Key")
  authQueryParamName: text('auth_query_param_name'), // Query param name for api_key_query
  // Encrypted secret storage (same pattern as user_api_keys)
  encryptedSecret: text('encrypted_secret'), // Encrypted API key/token
  iv: text('iv'), // Initialization vector for AES-GCM
  tag: text('tag'), // Authentication tag for AES-GCM
  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp('updated_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const integrationConnections = pgTable('integration_connections', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),
  providerKey: text('provider_key').notNull(), // e.g., 'prospeo', 'hunter', 'clearbit'
  name: text('name').notNull(), // User-facing label (e.g., "My Prospeo API")
  // Encrypted secret storage (same pattern as http_api_connections)
  encryptedSecret: text('encrypted_secret'), // Encrypted API key
  iv: text('iv'), // Initialization vector for AES-GCM
  tag: text('tag'), // Authentication tag for AES-GCM
  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp('updated_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const googleOAuthConnections = pgTable('google_oauth_connections', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),
  // Google account identification
  googleAccountId: text('google_account_id').notNull(), // Google's sub claim
  googleEmail: text('google_email').notNull(), // For display in connection selector
  googleName: text('google_name'), // Display name from Google profile
  // Encrypted OAuth tokens (AES-256-GCM)
  encryptedAccessToken: text('encrypted_access_token').notNull(),
  iv: text('iv').notNull(),
  tag: text('tag').notNull(),
  encryptedRefreshToken: text('encrypted_refresh_token').notNull(),
  ivRefresh: text('iv_refresh').notNull(),
  tagRefresh: text('tag_refresh').notNull(),
  // Token metadata
  tokenExpiresAt: timestamp('token_expires_at'),
  scopes: text('scopes').notNull(), // Space-separated scopes granted
  // Lifecycle
  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp('updated_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  revokedAt: timestamp('revoked_at'), // Set when user disconnects (soft delete)
});

// ==========================================
// Lists & Data Management (3 tables)
// ==========================================

export const lists = pgTable('lists', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),
  name: text('name').notNull(),
  jobId: text('job_id').unique(),
  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp('updated_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const listColumns = pgTable('list_columns', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  listId: text('list_id')
    .notNull()
    .references(() => lists.id, { onDelete: 'cascade' }),
  name: text('name').notNull(), // Display name from CSV header
  key: text('key').notNull(), // Stable database key (slugified)
  type: text('type').notNull(), // 'string' | 'jsonb'
  order: integer('order').notNull(), // Column order for display
  config: jsonb('config'), // Additional column configuration
  isCalculated: boolean('is_calculated').default(false), // Whether this is a calculated/formula column
  formula: text('formula'), // The formula expression (e.g., "=SUM(A:A)")
  formulaInputs: jsonb('formula_inputs'), // Array of column keys this formula depends on
  // AI Column fields
  columnKind: text('column_kind').notNull().default('normal'), // 'normal' | 'formula' | 'ai' | 'raven'
  aiPrompt: text('ai_prompt'), // The AI prompt template
  aiModel: text('ai_model'), // AI model used (e.g., 'gpt-4o-mini')
  aiReferencedColumns: jsonb('ai_referenced_columns'), // Array of column keys referenced in prompt
  aiConfig: jsonb('ai_config'), // Additional AI configuration
  // Conditional run fields
  conditionalFormula: text('conditional_formula'), // The condition formula (e.g., "=AND({{revenue}} > 1000000, {{industry}} = \"SaaS\")")
  conditionalEnabled: boolean('conditional_enabled').default(false), // Whether conditional run is enabled
  conditionalStats: jsonb('conditional_stats'), // Stats: {totalRows, passedRows, skippedRows, lastRun}
});

export const listRows = pgTable('list_rows', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  listId: text('list_id')
    .notNull()
    .references(() => lists.id, { onDelete: 'cascade' }),
  data: jsonb('data').notNull(), // JSON object with column keys -> values
  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

// ==========================================
// Requests & Reviews (3 tables)
// ==========================================

export const hostReviewRequests = pgTable('host_review_requests', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),
  host: text('host').notNull(), // The hostname that was blocked (e.g., "api.newservice.com")
  fullEndpoint: text('full_endpoint').notNull(), // The full URL that was attempted
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  reviewedBy: text('reviewed_by'), // Admin user ID who reviewed this request
  reviewedAt: timestamp('reviewed_at'),
  notes: text('notes'), // Internal notes for reviewing
  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const integrationRequests = pgTable('integration_requests', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),
  integrationName: text('integration_name').notNull(), // What integration they're requesting
  description: text('description'), // Additional details about their request
  status: text('status').notNull().default('pending'), // 'pending' | 'in_progress' | 'completed' | 'rejected'
  notes: text('notes'), // Internal notes for tracking
  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp('updated_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const featureRequests = pgTable('feature_requests', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id').notNull(),

  // Feature request content
  description: text('description').notNull(),

  // Request metadata
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'implemented'
  reviewedBy: text('reviewed_by'), // Admin user ID who reviewed this request
  reviewedAt: timestamp('reviewed_at'),
  notes: text('notes'), // Internal notes for reviewing

  createdAt: timestamp('created_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp('updated_at')
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});

// ==========================================
// Schema export for drizzle client
// ==========================================

export const listsSchema = {
  user_api_keys,
  httpApiConnections,
  integrationConnections,
  googleOAuthConnections,
  lists,
  listColumns,
  listRows,
  hostReviewRequests,
  integrationRequests,
  featureRequests,
};

// ==========================================
// Type exports
// ==========================================

export type List = typeof lists.$inferSelect;
export type NewList = typeof lists.$inferInsert;
export type ListColumn = typeof listColumns.$inferSelect;
export type NewListColumn = typeof listColumns.$inferInsert;
export type ListRow = typeof listRows.$inferSelect;
export type NewListRow = typeof listRows.$inferInsert;
export type HttpApiConnection = typeof httpApiConnections.$inferSelect;
export type NewHttpApiConnection = typeof httpApiConnections.$inferInsert;
export type HostReviewRequest = typeof hostReviewRequests.$inferSelect;
export type NewHostReviewRequest = typeof hostReviewRequests.$inferInsert;
export type IntegrationConnection = typeof integrationConnections.$inferSelect;
export type NewIntegrationConnection = typeof integrationConnections.$inferInsert;
export type GoogleOAuthConnection = typeof googleOAuthConnections.$inferSelect;
export type NewGoogleOAuthConnection = typeof googleOAuthConnections.$inferInsert;
export type IntegrationRequest = typeof integrationRequests.$inferSelect;
export type NewIntegrationRequest = typeof integrationRequests.$inferInsert;
export type FeatureRequest = typeof featureRequests.$inferSelect;
export type NewFeatureRequest = typeof featureRequests.$inferInsert;
