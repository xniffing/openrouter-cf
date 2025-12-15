import { drizzle } from 'drizzle-orm/d1';
import { parsedInvoices } from './schema.js';

/**
 * Initialize Drizzle database connection
 * @param {D1Database} db - D1 database instance from env.DB
 * @returns {ReturnType<typeof drizzle>}
 */
export function getDb(db) {
  return drizzle(db);
}

/**
 * Export schema for use in migrations and queries
 */
export { parsedInvoices };
