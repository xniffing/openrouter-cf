import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

/**
 * Parsed Invoices Table
 * Drizzle schema for D1 (SQLite) database
 * 
 * Note: D1 uses SQLite, so some PostgreSQL features are adapted:
 * - UUID -> TEXT (using crypto.randomUUID())
 * - JSONB -> TEXT (stored as JSON strings)
 * - DECIMAL -> REAL (SQLite doesn't have DECIMAL type)
 * - TIMESTAMP WITH TIME ZONE -> INTEGER (stored as Unix timestamp) or TEXT (ISO string)
 */
export const parsedInvoices = sqliteTable('parsed_invoices', {
  // Primary key - using TEXT for UUID
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  
  // Organization identifier (required, from webhook query parameter)
  organizationId: text('organization_id').notNull(),
  
  // Invoice identification
  invoiceNumber: text('invoice_number'),
  invoiceSeries: text('invoice_series'),
  invoiceType: text('invoice_type').default('invoice'), // invoice, receipt, credit_note, debit_note
  
  // Dates - stored as TEXT in ISO format (YYYY-MM-DD)
  invoiceDate: text('invoice_date'),
  dueDate: text('due_date'),
  
  // Vendor information
  vendorName: text('vendor_name'),
  vendorVat: text('vendor_vat'), // NIF/NIPC for Portugal
  vendorAddress: text('vendor_address'),
  vendorEmail: text('vendor_email'),
  vendorPhone: text('vendor_phone'),
  
  // Customer information
  customerName: text('customer_name'),
  customerVat: text('customer_vat'),
  customerAddress: text('customer_address'),
  
  // Financial data - using REAL for decimal numbers
  currency: text('currency').default('EUR'),
  subtotal: real('subtotal'),
  vatAmount: real('vat_amount'),
  totalAmount: real('total_amount'),
  discountAmount: real('discount_amount'),
  
  // Payment information
  paymentMethod: text('payment_method'),
  paymentIban: text('payment_iban'),
  paymentSwift: text('payment_swift'),
  paymentReference: text('payment_reference'),
  multibancoEntity: text('multibanco_entity'),
  multibancoReference: text('multibanco_reference'),
  
  // Portuguese specific fields
  atcud: text('atcud'), // Portuguese ATCUD code
  
  // Detailed data (JSON) - stored as TEXT in SQLite
  lineItems: text('line_items'), // JSON string
  vatBreakdown: text('vat_breakdown'), // JSON string
  rawJson: text('raw_json'), // JSON string
  
  // Processing metadata
  completenessScore: integer('completeness_score'), // 0-100
  aiConfidence: integer('ai_confidence'), // 0-100
  validationIssues: text('validation_issues'),
  needsReview: integer('needs_review', { mode: 'boolean' }).default(false),
  reviewed: integer('reviewed', { mode: 'boolean' }).default(false),
  reviewedBy: text('reviewed_by'),
  reviewedAt: integer('reviewed_at'), // Unix timestamp
  
  // Source information
  sourceType: text('source_type'), // webhook, email, manual, etc.
  sourceFilename: text('source_filename'),
  sourceEmailFrom: text('source_email_from'),
  sourceEmailSubject: text('source_email_subject'),
  
  // AI processing info
  modelUsed: text('model_used'),
  processingTimeMs: integer('processing_time_ms'),
  
  // Timestamps - stored as INTEGER (Unix timestamp) or TEXT (ISO string)
  processedAt: integer('processed_at').$defaultFn(() => Date.now()),
  createdAt: integer('created_at').$defaultFn(() => Date.now()),
  updatedAt: integer('updated_at').$defaultFn(() => Date.now()),
}, (table) => ({
  // Indexes for common queries
  organizationIdIdx: index('idx_invoices_organization_id').on(table.organizationId),
  invoiceNumberIdx: index('idx_invoices_invoice_number').on(table.invoiceNumber),
  invoiceDateIdx: index('idx_invoices_invoice_date').on(table.invoiceDate),
  vendorVatIdx: index('idx_invoices_vendor_vat').on(table.vendorVat),
  customerVatIdx: index('idx_invoices_customer_vat').on(table.customerVat),
  vendorNameIdx: index('idx_invoices_vendor_name').on(table.vendorName),
  needsReviewIdx: index('idx_invoices_needs_review').on(table.needsReview),
  processedAtIdx: index('idx_invoices_processed_at').on(table.processedAt),
  totalAmountIdx: index('idx_invoices_total_amount').on(table.totalAmount),
}));

// Export types for TypeScript (if you migrate to TS later)
// export type ParsedInvoice = typeof parsedInvoices.$inferSelect;
// export type NewParsedInvoice = typeof parsedInvoices.$inferInsert;
