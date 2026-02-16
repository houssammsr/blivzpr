import { createAccessControl } from "better-auth/plugins/access";

/**
 * Define what actions can be performed on each resource
 * This is the foundation of your Role-Based Access Control (RBAC)
 */
export const statement = {
  user: ["read", "update", "delete", "ban"],
  settings: ["read", "update"],
} as const;

// Create access controller
export const ac = createAccessControl(statement);

/**
 * Define roles with specific permissions
 * Note: We only define roles that have actual permissions.
 * The default 'user' role with no admin permissions is handled automatically by Better Auth.
 */

// Admin role - full access to admin operations
export const adminRole = ac.newRole({
  user: ["read", "update", "delete", "ban"],
  settings: ["read", "update"],
});
