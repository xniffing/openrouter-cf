ALTER TABLE `parsed_invoices` ADD `organization_id` text NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_invoices_organization_id` ON `parsed_invoices` (`organization_id`);