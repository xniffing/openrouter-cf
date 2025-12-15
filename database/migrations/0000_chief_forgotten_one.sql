CREATE TABLE `parsed_invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_number` text,
	`invoice_series` text,
	`invoice_type` text DEFAULT 'invoice',
	`invoice_date` text,
	`due_date` text,
	`vendor_name` text,
	`vendor_vat` text,
	`vendor_address` text,
	`vendor_email` text,
	`vendor_phone` text,
	`customer_name` text,
	`customer_vat` text,
	`customer_address` text,
	`currency` text DEFAULT 'EUR',
	`subtotal` real,
	`vat_amount` real,
	`total_amount` real,
	`discount_amount` real,
	`payment_method` text,
	`payment_iban` text,
	`payment_swift` text,
	`payment_reference` text,
	`multibanco_entity` text,
	`multibanco_reference` text,
	`atcud` text,
	`line_items` text,
	`vat_breakdown` text,
	`raw_json` text,
	`completeness_score` integer,
	`ai_confidence` integer,
	`validation_issues` text,
	`needs_review` integer DEFAULT false,
	`reviewed` integer DEFAULT false,
	`reviewed_by` text,
	`reviewed_at` integer,
	`source_type` text,
	`source_filename` text,
	`source_email_from` text,
	`source_email_subject` text,
	`model_used` text,
	`processing_time_ms` integer,
	`processed_at` integer,
	`created_at` integer,
	`updated_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_invoices_invoice_number` ON `parsed_invoices` (`invoice_number`);--> statement-breakpoint
CREATE INDEX `idx_invoices_invoice_date` ON `parsed_invoices` (`invoice_date`);--> statement-breakpoint
CREATE INDEX `idx_invoices_vendor_vat` ON `parsed_invoices` (`vendor_vat`);--> statement-breakpoint
CREATE INDEX `idx_invoices_customer_vat` ON `parsed_invoices` (`customer_vat`);--> statement-breakpoint
CREATE INDEX `idx_invoices_vendor_name` ON `parsed_invoices` (`vendor_name`);--> statement-breakpoint
CREATE INDEX `idx_invoices_needs_review` ON `parsed_invoices` (`needs_review`);--> statement-breakpoint
CREATE INDEX `idx_invoices_processed_at` ON `parsed_invoices` (`processed_at`);--> statement-breakpoint
CREATE INDEX `idx_invoices_total_amount` ON `parsed_invoices` (`total_amount`);