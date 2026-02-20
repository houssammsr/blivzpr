/**
 * Credit costs for different enrichment task types
 */

export const CREDIT_COSTS = {
  eagle: 2, // AI Research (Raven)
  scrape_answer: 2, // Scrape & Answer
  aitext: 0, // AI Text - free
  http_api: 0, // HTTP API - free
  integration: 0, // Integration - free
  raven: 2, // Legacy Raven - same as eagle
  falcon: 2, // Falcon research
  falcon_v2: 2, // Falcon V2 research
} as const;

export type TaskType = keyof typeof CREDIT_COSTS;

/**
 * Get the credit cost for a specific task type
 */
export function getCreditCost(taskType: string): number {
  return CREDIT_COSTS[taskType as TaskType] ?? 0;
}

/**
 * Calculate total credits needed for a job
 */
export function calculateJobCreditCost(taskType: string, rowCount: number): number {
  return getCreditCost(taskType) * rowCount;
}

/**
 * Calculate how many rows can be processed with available credits
 */
export function calculateAffordableRows(taskType: string, availableCredits: number): number {
  const costPerTask = getCreditCost(taskType);
  if (costPerTask === 0) return Infinity;
  return Math.floor(availableCredits / costPerTask);
}

/**
 * Check if a task type requires credits
 */
export function requiresCredits(taskType: string): boolean {
  return getCreditCost(taskType) > 0;
}
