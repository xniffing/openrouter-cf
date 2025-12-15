# Database Setup with Drizzle ORM and D1

This project uses [Drizzle ORM](https://orm.drizzle.team/) with Cloudflare D1 (SQLite) for database operations.

## Setup Instructions

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Create D1 Database

Create a D1 database in Cloudflare:

```bash
# Create the database
wrangler d1 create invoice-db

# This will output a database_id - copy it and update wrangler.toml
```

Update `wrangler.toml` with the `database_id`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "invoice-db"
database_id = "your-database-id-here"
```

### 3. Generate Migrations

Generate migration files from the schema:

```bash
pnpm run db:generate
```

This creates SQL migration files in `database/migrations/`.

### 4. Apply Migrations

**For local development:**
```bash
pnpm run db:migrate:local
```

**For production:**
```bash
pnpm run db:migrate
```

### 5. Use in Your Worker Code

In your `src/index.js`:

```javascript
import { getDb, parsedInvoices } from '../database/db.js';
import { insertInvoice, getInvoiceById } from '../database/example-usage.js';
import { eq } from 'drizzle-orm';

export default {
  async fetch(request, env, ctx) {
    // Access database via env.DB
    const db = getDb(env.DB);
    
    // Example: Insert invoice
    const invoice = await insertInvoice(env.DB, parsedData);
    
    // Example: Query invoice
    const found = await db
      .select()
      .from(parsedInvoices)
      .where(eq(parsedInvoices.id, invoiceId))
      .limit(1);
    
    // ... rest of your code
  }
};
```

## Schema Differences from PostgreSQL

Since D1 uses SQLite, some PostgreSQL features are adapted:

- **UUID**: Uses `TEXT` with `crypto.randomUUID()` instead of PostgreSQL's UUID extension
- **JSONB**: Stored as `TEXT` (JSON strings) - parse with `JSON.parse()` when reading
- **DECIMAL**: Uses `REAL` (SQLite doesn't have DECIMAL type)
- **Timestamps**: Stored as `INTEGER` (Unix timestamps) instead of `TIMESTAMP WITH TIME ZONE`
- **Dates**: Stored as `TEXT` in ISO format (YYYY-MM-DD)
- **Booleans**: Stored as `INTEGER` (0/1) with Drizzle's boolean mode
- **Full-text search**: Would require FTS5 virtual table (not included in base schema)
- **Triggers**: Can be added but simpler to handle in application code
- **Views**: Can be created but simpler to use Drizzle queries

## Available Scripts

- `pnpm run db:generate` - Generate migration files from schema
- `pnpm run db:migrate` - Apply migrations to production D1 database
- `pnpm run db:migrate:local` - Apply migrations to local D1 database
- `pnpm run db:studio` - Open Drizzle Studio (database GUI)

## Migration Workflow

1. Modify `database/schema.js`
2. Run `pnpm run db:generate` to create migration SQL
3. Review the generated SQL in `database/migrations/`
4. Run `pnpm run db:migrate:local` to test locally
5. Run `pnpm run db:migrate` to apply to production

## Example Queries

See `database/example-usage.js` for common query patterns:
- Insert invoice
- Get invoice by ID
- Get invoices pending review
- Get invoices by vendor VAT
- Mark invoice as reviewed
- Get monthly statistics
- Search invoices by vendor name
