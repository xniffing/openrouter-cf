/**
 * Example usage of Drizzle ORM with D1 database
 * This file shows how to use the schema in your Worker code
 */

import { getDb, parsedInvoices } from './db.js';
import { eq, and, desc, sql } from 'drizzle-orm';

/**
 * Example: Insert a parsed invoice
 */
export async function insertInvoice(db, invoiceData) {
  const dbClient = getDb(db);
  
  // Prepare the data - convert objects to JSON strings for SQLite
  const invoice = {
    invoiceNumber: invoiceData.invoice?.number || null,
    invoiceSeries: invoiceData.invoice?.series || null,
    invoiceType: invoiceData.invoice?.type || 'invoice',
    invoiceDate: invoiceData.invoice?.date || null,
    dueDate: invoiceData.invoice?.due_date || null,
    
    vendorName: invoiceData.vendor?.name || null,
    vendorVat: invoiceData.vendor?.vat_number || null,
    vendorAddress: invoiceData.vendor?.address || null,
    vendorEmail: invoiceData.vendor?.email || null,
    vendorPhone: invoiceData.vendor?.phone || null,
    
    customerName: invoiceData.customer?.name || null,
    customerVat: invoiceData.customer?.vat_number || null,
    customerAddress: invoiceData.customer?.address || null,
    
    currency: invoiceData.invoice?.currency || 'EUR',
    subtotal: invoiceData.totals?.subtotal || null,
    vatAmount: invoiceData.totals?.vat_total || null,
    totalAmount: invoiceData.totals?.total || null,
    discountAmount: invoiceData.totals?.discount_total || null,
    
    paymentMethod: invoiceData.payment?.method || null,
    paymentIban: invoiceData.payment?.iban || null,
    paymentSwift: invoiceData.payment?.swift_bic || null,
    paymentReference: invoiceData.payment?.payment_reference || null,
    multibancoEntity: invoiceData.payment?.multibanco_entity || null,
    multibancoReference: invoiceData.payment?.multibanco_reference || null,
    
    atcud: invoiceData.invoice?.atcud || null,
    
    // Convert objects/arrays to JSON strings
    lineItems: invoiceData.line_items ? JSON.stringify(invoiceData.line_items) : null,
    vatBreakdown: invoiceData.totals?.vat_breakdown ? JSON.stringify(invoiceData.totals.vat_breakdown) : null,
    rawJson: JSON.stringify(invoiceData),
    
    completenessScore: calculateCompletenessScore(invoiceData),
    aiConfidence: invoiceData.confidence_score || null,
    needsReview: invoiceData.confidence_score < 80 || false,
    
    sourceType: 'webhook',
    modelUsed: 'gemma-3-12b-it',
    processingTimeMs: invoiceData.processing_time_ms || null,
    
    createdAt: Date.now(),
    updatedAt: Date.now(),
    processedAt: Date.now(),
  };
  
  const result = await dbClient.insert(parsedInvoices).values(invoice).returning();
  return result[0];
}

/**
 * Example: Get invoice by ID
 */
export async function getInvoiceById(db, invoiceId) {
  const dbClient = getDb(db);
  const result = await dbClient
    .select()
    .from(parsedInvoices)
    .where(eq(parsedInvoices.id, invoiceId))
    .limit(1);
  
  if (result.length === 0) return null;
  
  // Parse JSON fields
  const invoice = result[0];
  return {
    ...invoice,
    lineItems: invoice.lineItems ? JSON.parse(invoice.lineItems) : null,
    vatBreakdown: invoice.vatBreakdown ? JSON.parse(invoice.vatBreakdown) : null,
    rawJson: invoice.rawJson ? JSON.parse(invoice.rawJson) : null,
  };
}

/**
 * Example: Get invoices pending review
 */
export async function getInvoicesPendingReview(db, limit = 50) {
  const dbClient = getDb(db);
  const result = await dbClient
    .select({
      id: parsedInvoices.id,
      invoiceNumber: parsedInvoices.invoiceNumber,
      vendorName: parsedInvoices.vendorName,
      vendorVat: parsedInvoices.vendorVat,
      invoiceDate: parsedInvoices.invoiceDate,
      totalAmount: parsedInvoices.totalAmount,
      currency: parsedInvoices.currency,
      validationIssues: parsedInvoices.validationIssues,
      completenessScore: parsedInvoices.completenessScore,
      aiConfidence: parsedInvoices.aiConfidence,
      processedAt: parsedInvoices.processedAt,
    })
    .from(parsedInvoices)
    .where(
      and(
        eq(parsedInvoices.needsReview, true),
        eq(parsedInvoices.reviewed, false)
      )
    )
    .orderBy(desc(parsedInvoices.processedAt))
    .limit(limit);
  
  return result;
}

/**
 * Example: Get invoices by vendor VAT
 */
export async function getInvoicesByVendorVat(db, vendorVat) {
  const dbClient = getDb(db);
  const result = await dbClient
    .select()
    .from(parsedInvoices)
    .where(eq(parsedInvoices.vendorVat, vendorVat))
    .orderBy(desc(parsedInvoices.invoiceDate));
  
  return result.map(invoice => ({
    ...invoice,
    lineItems: invoice.lineItems ? JSON.parse(invoice.lineItems) : null,
    vatBreakdown: invoice.vatBreakdown ? JSON.parse(invoice.vatBreakdown) : null,
  }));
}

/**
 * Example: Mark invoice as reviewed
 */
export async function markInvoiceAsReviewed(db, invoiceId, reviewedBy) {
  const dbClient = getDb(db);
  const result = await dbClient
    .update(parsedInvoices)
    .set({
      reviewed: true,
      reviewedBy: reviewedBy,
      reviewedAt: Date.now(),
      updatedAt: Date.now(),
    })
    .where(eq(parsedInvoices.id, invoiceId))
    .returning();
  
  return result[0];
}

/**
 * Example: Get monthly invoice statistics
 * Note: SQLite date functions are different from PostgreSQL
 */
export async function getMonthlyStatistics(db, months = 12) {
  const dbClient = getDb(db);
  
  // SQLite date formatting - extract year-month from date string
  const result = await dbClient
    .select({
      month: sql`strftime('%Y-%m', ${parsedInvoices.invoiceDate})`.as('month'),
      totalInvoices: sql`COUNT(*)`.as('total_invoices'),
      totalAmount: sql`SUM(${parsedInvoices.totalAmount})`.as('total_amount'),
      totalVat: sql`SUM(${parsedInvoices.vatAmount})`.as('total_vat'),
      avgCompleteness: sql`AVG(${parsedInvoices.completenessScore})`.as('avg_completeness'),
      avgConfidence: sql`AVG(${parsedInvoices.aiConfidence})`.as('avg_confidence'),
      needsReviewCount: sql`SUM(CASE WHEN ${parsedInvoices.needsReview} = 1 THEN 1 ELSE 0 END)`.as('needs_review_count'),
      avgProcessingTime: sql`AVG(${parsedInvoices.processingTimeMs})`.as('avg_processing_time_ms'),
    })
    .from(parsedInvoices)
    .where(sql`${parsedInvoices.invoiceDate} IS NOT NULL`)
    .groupBy(sql`strftime('%Y-%m', ${parsedInvoices.invoiceDate})`)
    .orderBy(desc(sql`month`))
    .limit(months);
  
  return result;
}

/**
 * Example: Search invoices by vendor name (simple LIKE search)
 * For full-text search, you'd need to set up FTS5 virtual table in SQLite
 */
export async function searchInvoicesByVendorName(db, searchTerm, limit = 50) {
  const dbClient = getDb(db);
  const result = await dbClient
    .select()
    .from(parsedInvoices)
    .where(sql`${parsedInvoices.vendorName} LIKE ${'%' + searchTerm + '%'}`)
    .limit(limit);
  
  return result.map(invoice => ({
    ...invoice,
    lineItems: invoice.lineItems ? JSON.parse(invoice.lineItems) : null,
  }));
}

/**
 * Helper: Calculate completeness score (0-100)
 */
function calculateCompletenessScore(data) {
  let score = 0;
  const maxScore = 100;
  
  // Vendor info (30 points)
  if (data.vendor?.name) score += 10;
  if (data.vendor?.vat_number) score += 10;
  if (data.vendor?.address) score += 10;
  
  // Invoice basics (20 points)
  if (data.invoice?.number) score += 10;
  if (data.invoice?.date) score += 10;
  
  // Financial data (30 points)
  if (data.totals?.subtotal !== undefined) score += 10;
  if (data.totals?.vat_total !== undefined) score += 10;
  if (data.totals?.total !== undefined) score += 10;
  
  // Line items (20 points)
  if (data.line_items && data.line_items.length > 0) score += 20;
  
  return Math.min(score, maxScore);
}
