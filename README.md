# Invoice Parser System

AI-powered invoice parsing system using **n8n** for workflow orchestration and **Cloudflare Workers** with **OpenRouter API** (Google Gemini 2.0 Flash) for intelligent data extraction. Data is stored in **Cloudflare D1** (SQLite) using **Drizzle ORM** for type-safe database operations.

## Architecture Overview

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────────────────┐
│  Invoice Input  │────▶│   n8n Workflow   │────▶│  Cloudflare Worker          │
│                 │     │                  │     │  + OpenRouter API           │
│  • Webhook      │     │  • Route by type │     │  (Gemini 2.5 Flash)         │
│  • Email (IMAP) │     │  • Call Worker   │     │                             │
│  • File Watch   │     │  • Validate      │     │  • Image/PDF Analysis       │
└─────────────────┘     │  • Transform     │     │  • Text Extraction          │
                        │  • Store         │     │  • JSON Structuring         │
                        │  • Notify        │     │  • Store to D1              │
                        └──────────────────┘     └─────────────────────────────┘
                                 │                            │
                                 │                            ▼
                                 ▼              ┌─────────────────────────────┐
                        ┌──────────────────┐    │  Structured Invoice Data    │
                        │   Cloudflare D1  │    │                             │
                        │   (SQLite)       │◀───│  • Vendor info              │
                        │   + Drizzle ORM  │    │  • Customer info            │
                        │                  │    │  • Line items               │
                        │  • Store parsed  │    │  • Totals & VAT             │
                        │  • Analytics     │    │  • Payment details          │
                        │  • Review queue  │    └─────────────────────────────┘
                        └──────────────────┘
```

## Components

### 1. Cloudflare Worker (`src/index.js`)

AI-powered invoice parsing service using OpenRouter API with Google Gemini 2.0 Flash Vision.

**Features:**
- Vision-based invoice analysis (images and PDFs)
- Native PDF support (no conversion needed)
- Portuguese invoice format support (NIF, ATCUD, etc.)
- Multiple input methods (base64, URL, file upload)
- Structured JSON output with automatic database storage

**Endpoints:**
| Method | Path | Description |
|--------|------|-------------|
| POST | `/parse` | Parse invoice image or PDF |
| GET | `/health` | Health check |

### 2. n8n Workflow (`n8n-workflow.json`)

Automated invoice processing pipeline.

**Triggers:**
- Webhook (HTTP POST)
- Email (IMAP) - disabled by default
- File watch - not included, add as needed

**Processing Steps:**
1. Receive invoice (webhook/email)
2. Send directly to Cloudflare Worker (supports images and PDFs natively)
3. Validate and transform data
4. Save to database (handled by Worker)
5. Send notifications (Slack/Email)
6. Queue for review if needed

### 3. Database (`database/schema.js`)

**D1 (SQLite)** database with **Drizzle ORM** for type-safe database operations.

**Key Features:**
- Full invoice data storage
- Portuguese-specific fields (NIF, ATCUD)
- Line items stored as JSON (TEXT in SQLite)
- Indexed queries for fast lookups
- Type-safe queries with Drizzle ORM

**Schema Files:**
- `database/schema.js` - Drizzle schema definition
- `database/db.js` - Database connection helper
- `database/example-usage.js` - Example query functions
- `database/migrations/` - Generated migration files

## Quick Start

### Prerequisites

- [Cloudflare account](https://cloudflare.com) with D1 enabled
- [OpenRouter account](https://openrouter.ai) with API key
- [n8n instance](https://n8n.io) (self-hosted or cloud)
- Node.js 18+
- pnpm (or npm/yarn)

### 1. Deploy Cloudflare Worker

```bash
# Clone/navigate to project
cd invoice-parser

# Install dependencies
pnpm install

# Login to Cloudflare
pnpm wrangler login

# Create D1 database
pnpm wrangler d1 create invoice-db
# Copy the database_id from output

# Update wrangler.toml with the database_id:
# [[d1_databases]]
# database_id = "your-database-id-here"

# Generate database migrations
pnpm run db:generate

# Apply migrations locally (for testing)
pnpm run db:migrate:local

# Set API key secret (for authenticating requests to your worker)
pnpm wrangler secret put API_KEY
# Enter a strong random string when prompted

# Set OpenRouter API key (get from https://openrouter.ai/settings/keys)
pnpm wrangler secret put OPENROUTER_API_KEY
# Enter your OpenRouter API key when prompted

# Deploy
pnpm wrangler deploy

# Apply migrations to production
pnpm run db:migrate

# Note your worker URL: https://invoice-parser.<your-subdomain>.workers.dev
```

### 2. Database Setup

The database is automatically configured via D1. After creating the database and running migrations, it's ready to use.

**Available Database Scripts:**
- `pnpm run db:generate` - Generate migration files from schema
- `pnpm run db:migrate` - Apply migrations to production D1
- `pnpm run db:migrate:local` - Apply migrations to local D1
- `pnpm run db:studio` - Open Drizzle Studio (database GUI)

**Using the Database in Your Code:**
```javascript
import { getDb, parsedInvoices } from './database/db.js';
import { eq } from 'drizzle-orm';

export default {
  async fetch(request, env, ctx) {
    const db = getDb(env.DB);
    
    // Query invoices
    const invoices = await db
      .select()
      .from(parsedInvoices)
      .where(eq(parsedInvoices.needsReview, true));
    
    // ... rest of your code
  }
};
```

See `database/example-usage.js` for more examples.

### 3. Import n8n Workflow

1. Open your n8n instance
2. Go to **Workflows** → **Import from File**
3. Select `n8n-workflow.json`
4. Update credentials:
   - **Invoice Parser API Key**: Create HTTP Header Auth with `Authorization: Bearer YOUR_API_KEY`
   - **Slack** (optional): For notifications
   - **SMTP** (optional): For email notifications
   
   **Note:** 
   - Database is handled directly by the Cloudflare Worker via D1 binding - no separate database connection needed in n8n.
   - PDF conversion is no longer needed - Gemini 2.0 Flash supports PDFs natively.

5. Update the Worker URL in "Parse Invoice" node:
   ```
   https://invoice-parser.YOUR_SUBDOMAIN.workers.dev/parse
   ```

6. Activate the workflow

### 4. Test

```bash
# Test worker with image URL
curl -X POST https://invoice-parser.YOUR_SUBDOMAIN.workers.dev/parse \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"image_url": "https://example.com/sample-invoice.jpg"}'

# Test worker with PDF URL (native support)
curl -X POST https://invoice-parser.YOUR_SUBDOMAIN.workers.dev/parse \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"image_url": "https://example.com/sample-invoice.pdf"}'

# Test via n8n webhook
curl -X POST https://your-n8n.example.com/webhook/invoice-upload \
  -F "file=@invoice.pdf"
```

## API Reference

### Parse Invoice

**Endpoint:** `POST /parse`

**Headers:**
```
Authorization: Bearer YOUR_API_KEY
Content-Type: application/json | multipart/form-data
```

**JSON Body:**
```json
{
  "image_base64": "base64-encoded-image",
  "mime_type": "image/jpeg"
}
```
or
```json
{
  "image_url": "https://example.com/invoice.jpg"
}
```

**Multipart Form:**
```
file: <binary image data>
```

**Response:**
```json
{
  "success": true,
  "data": {
    "vendor": {
      "name": "Example Company Lda",
      "vat_number": "123456789",
      "address": "Rua do Exemplo, 123",
      "postal_code": "1000-001",
      "city": "Lisboa",
      "country": "Portugal"
    },
    "customer": {
      "name": "Customer Name",
      "vat_number": "987654321"
    },
    "invoice": {
      "type": "invoice",
      "number": "FT 2024/0001",
      "date": "2024-01-15",
      "due_date": "2024-02-15",
      "currency": "EUR",
      "atcud": "ABCD1234-1"
    },
    "line_items": [
      {
        "description": "Serviço de Consultoria",
        "quantity": 10,
        "unit": "hora",
        "unit_price": 50.00,
        "vat_rate": 23,
        "total_with_vat": 615.00
      }
    ],
    "totals": {
      "subtotal": 500.00,
      "vat_total": 115.00,
      "total": 615.00
    },
    "payment": {
      "method": "transferência bancária",
      "iban": "PT50000000000000000000000"
    },
    "confidence_score": 95
  },
  "invoice_id": "abc123-def456-ghi789",
  "model": "google/gemini-2.0-flash-exp:free",
  "processing_time_ms": 2340,
  "timestamp": "2024-01-15T10:30:00.000Z",
  "request_id": "abc123"
}
```

## Configuration

### Environment Variables

**Cloudflare Worker Secrets (set via `wrangler secret put`):**

| Variable | Description |
|----------|-------------|
| `API_KEY` | Secret API key for authenticating requests to your worker |
| `OPENROUTER_API_KEY` | OpenRouter API key (get from https://openrouter.ai/settings/keys) |

**Cloudflare Worker Bindings (`wrangler.toml`):**

| Binding | Description |
|---------|-------------|
| `DB` | D1 database binding (automatically configured) |
| `ENVIRONMENT` | Environment name (production/staging) |

### n8n Credentials

| Credential Type | Usage |
|-----------------|-------|
| HTTP Header Auth | Invoice Parser API Key |
| Slack API | Notifications (optional) |
| SMTP | Email notifications (optional) |
| IMAP | Email trigger (optional) |

**Note:** Database operations are handled by the Cloudflare Worker using D1, so no database credentials are needed in n8n.

## Output Schema

The system extracts and standardizes invoice data into a consistent schema:

```typescript
interface ParsedInvoice {
  vendor: {
    name: string;
    vat_number: string;  // NIF/NIPC
    address: string;
    postal_code: string;
    city: string;
    country: string;
    phone?: string;
    email?: string;
  };
  customer: {
    name: string;
    vat_number?: string;
    address?: string;
  };
  invoice: {
    type: 'invoice' | 'receipt' | 'credit_note' | 'debit_note';
    number: string;
    series?: string;
    date: string;  // ISO format
    due_date?: string;
    currency: string;
    atcud?: string;  // Portuguese ATCUD
  };
  line_items: Array<{
    description: string;
    quantity: number;
    unit?: string;
    unit_price: number;
    vat_rate: number;
    total_with_vat: number;
  }>;
  totals: {
    subtotal: number;
    vat_breakdown: Array<{rate: number; base: number; amount: number}>;
    vat_total: number;
    total: number;
  };
  payment: {
    method?: string;
    iban?: string;
    multibanco_entity?: string;
    multibanco_reference?: string;
  };
  confidence_score: number;  // 0-100
}
```

## Limitations & Considerations

### Gemini 2.0 Flash Vision Capabilities

- Works well with clear, high-resolution invoice images and PDFs
- Native PDF support - no conversion needed
- May struggle with handwritten invoices
- Very small text may not be extracted accurately
- Free tier has rate limits (temporary 429 errors)

### Recommendations

1. **Image Quality**: Ensure invoices are at least 300 DPI
2. **PDF Support**: Send PDFs directly - no conversion needed
3. **Validation**: Always validate critical fields (NIF, totals)
4. **Rate Limits**: If using free tier, implement retry logic for 429 errors
5. **Review Queue**: Use the needs_review flag for uncertain extractions
6. **Credits**: For high-volume use, add credits to your OpenRouter account

## Cost Estimation

| Component | Pricing |
|-----------|---------|
| OpenRouter (Gemini 2.0 Flash) | Free tier available, or ~$0.10/1M input tokens |
| Cloudflare Workers | 100,000 free requests/day |
| Cloudflare D1 | 5GB storage, 5M reads, 100K writes free/month |
| n8n Cloud | From €20/month or self-host |

For ~1,000 invoices/month: **~€0-10/month** (excluding n8n hosting)

**Notes:**
- `google/gemini-2.0-flash-exp:free` has generous free limits but occasional rate limiting
- For production use, add credits to OpenRouter to avoid rate limits
- D1 is included in Cloudflare's free tier

## Troubleshooting

### Common Issues

**"Invalid API key" error:**
- Verify the API_KEY secret is set: `wrangler secret list`
- Check Authorization header format: `Bearer YOUR_KEY`

**"OpenRouter API error: 429 Too Many Requests":**
- Free tier is temporarily rate-limited
- Wait a few seconds and retry
- Add credits to your OpenRouter account for higher limits
- Consider using a paid model: change to `google/gemini-2.0-flash-001`

**"OpenRouter API error: 402 Payment Required":**
- Your OpenRouter account needs credits
- Add credits at https://openrouter.ai/settings/credits
- Or switch to free model: `google/gemini-2.0-flash-exp:free`

**Empty or partial extraction:**
- Check image quality and resolution
- For PDFs, ensure they are not password-protected
- Review raw_response for model output issues

**Slow processing:**
- OpenRouter API typically responds in 2-8 seconds
- Large images/PDFs take longer
- Consider image compression before sending

**Database migration issues:**
- Verify `migrations_dir` is set correctly in `wrangler.toml`
- Check that migrations were generated: `pnpm run db:generate`
- Ensure database_id is set in `wrangler.toml`
- For local testing: `pnpm run db:migrate:local`

## License

MIT License

---

Built for Portuguese invoice processing 🇵🇹
