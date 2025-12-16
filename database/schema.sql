-- Invoice Parser Database Schema
-- PostgreSQL schema for storing parsed invoice data

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Main invoices table
CREATE TABLE IF NOT EXISTS parsed_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    
    -- Organization identifier (required, from webhook query parameter)
    organization_id VARCHAR(100) NOT NULL,
    
    -- Invoice identification
    invoice_number VARCHAR(100),
    invoice_series VARCHAR(50),
    invoice_type VARCHAR(50) DEFAULT 'invoice', -- invoice, receipt, credit_note, debit_note
    
    -- Dates
    invoice_date DATE,
    due_date DATE,
    
    -- Vendor information
    vendor_name VARCHAR(255),
    vendor_vat VARCHAR(20), -- NIF/NIPC for Portugal
    vendor_address TEXT,
    vendor_email VARCHAR(255),
    vendor_phone VARCHAR(50),
    
    -- Customer information
    customer_name VARCHAR(255),
    customer_vat VARCHAR(20),
    customer_address TEXT,
    
    -- Financial data
    currency VARCHAR(3) DEFAULT 'EUR',
    subtotal DECIMAL(12,2),
    vat_amount DECIMAL(12,2),
    total_amount DECIMAL(12,2),
    discount_amount DECIMAL(12,2),
    
    -- Payment information
    payment_method VARCHAR(100),
    payment_iban VARCHAR(50),
    payment_swift VARCHAR(20),
    payment_reference VARCHAR(100),
    multibanco_entity VARCHAR(10),
    multibanco_reference VARCHAR(20),
    
    -- Portuguese specific fields
    atcud VARCHAR(100), -- Portuguese ATCUD code
    
    -- Detailed data (JSON)
    line_items JSONB, -- Array of line items
    vat_breakdown JSONB, -- VAT breakdown by rate
    raw_json JSONB, -- Full parsed response
    
    -- Processing metadata
    completeness_score INTEGER, -- 0-100
    ai_confidence INTEGER, -- 0-100
    validation_issues TEXT,
    needs_review BOOLEAN DEFAULT false,
    reviewed BOOLEAN DEFAULT false,
    reviewed_by VARCHAR(100),
    reviewed_at TIMESTAMP WITH TIME ZONE,
    
    -- Source information
    source_type VARCHAR(50), -- webhook, email, manual, etc.
    source_filename VARCHAR(255),
    source_email_from VARCHAR(255),
    source_email_subject VARCHAR(500),
    
    -- AI processing info
    model_used VARCHAR(100),
    processing_time_ms INTEGER,
    
    -- Timestamps
    processed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for common queries
CREATE INDEX idx_invoices_organization_id ON parsed_invoices(organization_id);
CREATE INDEX idx_invoices_invoice_number ON parsed_invoices(invoice_number);
CREATE INDEX idx_invoices_invoice_date ON parsed_invoices(invoice_date);
CREATE INDEX idx_invoices_vendor_vat ON parsed_invoices(vendor_vat);
CREATE INDEX idx_invoices_customer_vat ON parsed_invoices(customer_vat);
CREATE INDEX idx_invoices_vendor_name ON parsed_invoices(vendor_name);
CREATE INDEX idx_invoices_needs_review ON parsed_invoices(needs_review) WHERE needs_review = true;
CREATE INDEX idx_invoices_processed_at ON parsed_invoices(processed_at);
CREATE INDEX idx_invoices_total_amount ON parsed_invoices(total_amount);

-- Full text search on vendor and customer names
CREATE INDEX idx_invoices_vendor_name_fts ON parsed_invoices USING gin(to_tsvector('portuguese', vendor_name));
CREATE INDEX idx_invoices_customer_name_fts ON parsed_invoices USING gin(to_tsvector('portuguese', customer_name));

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_parsed_invoices_updated_at 
    BEFORE UPDATE ON parsed_invoices 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- View for invoices pending review
CREATE OR REPLACE VIEW invoices_pending_review AS
SELECT 
    id,
    organization_id,
    invoice_number,
    vendor_name,
    vendor_vat,
    invoice_date,
    total_amount,
    currency,
    validation_issues,
    completeness_score,
    ai_confidence,
    processed_at
FROM parsed_invoices
WHERE needs_review = true AND reviewed = false
ORDER BY processed_at DESC;

-- View for invoice statistics
CREATE OR REPLACE VIEW invoice_statistics AS
SELECT 
    DATE_TRUNC('month', invoice_date) AS month,
    COUNT(*) AS total_invoices,
    SUM(total_amount) AS total_amount,
    SUM(vat_amount) AS total_vat,
    AVG(completeness_score) AS avg_completeness,
    AVG(ai_confidence) AS avg_confidence,
    COUNT(*) FILTER (WHERE needs_review = true) AS needs_review_count,
    AVG(processing_time_ms) AS avg_processing_time_ms
FROM parsed_invoices
WHERE invoice_date IS NOT NULL
GROUP BY DATE_TRUNC('month', invoice_date)
ORDER BY month DESC;

-- View for vendor summary
CREATE OR REPLACE VIEW vendor_summary AS
SELECT 
    vendor_name,
    vendor_vat,
    COUNT(*) AS invoice_count,
    SUM(total_amount) AS total_amount,
    MIN(invoice_date) AS first_invoice,
    MAX(invoice_date) AS last_invoice
FROM parsed_invoices
WHERE vendor_name IS NOT NULL
GROUP BY vendor_name, vendor_vat
ORDER BY invoice_count DESC;

-- Sample queries
-- ===============

-- Find all invoices from a specific vendor
-- SELECT * FROM parsed_invoices WHERE vendor_vat = '123456789';

-- Get invoices needing review
-- SELECT * FROM invoices_pending_review;

-- Monthly invoice totals
-- SELECT * FROM invoice_statistics;

-- Search vendor by name (Portuguese full-text)
-- SELECT * FROM parsed_invoices 
-- WHERE to_tsvector('portuguese', vendor_name) @@ to_tsquery('portuguese', 'empresa');

-- Get invoice with line items expanded
-- SELECT 
--     invoice_number,
--     vendor_name,
--     total_amount,
--     jsonb_array_elements(line_items) AS line_item
-- FROM parsed_invoices
-- WHERE invoice_number = 'FT 2024/001';

-- Mark invoice as reviewed
-- UPDATE parsed_invoices 
-- SET reviewed = true, reviewed_by = 'user@example.com', reviewed_at = NOW()
-- WHERE id = 'uuid-here';
