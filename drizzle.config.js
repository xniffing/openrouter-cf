import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './database/schema.js',
  out: './database/migrations',
  dialect: 'sqlite',
  driver: 'd1-http',
  dbCredentials: {
    wranglerConfigPath: './wrangler.toml',
    dbName: 'invoice-db',
  },
  verbose: true,
  strict: true,
});
