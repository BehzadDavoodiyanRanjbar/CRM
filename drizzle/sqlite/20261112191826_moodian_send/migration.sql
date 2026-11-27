CREATE TABLE `tax_send_logs` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`invoice_id` text,
	`action` text NOT NULL,
	`uid` text,
	`reference_number` text,
	`request_trace_id` text,
	`http_status` integer,
	`ok` integer NOT NULL,
	`message` text,
	`user_id` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_tax_send_logs_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
ALTER TABLE `invoices` ADD `send_uid` text;--> statement-breakpoint
ALTER TABLE `tax_settings` ADD `api_url` text;--> statement-breakpoint
ALTER TABLE `tax_settings` ADD `org_key_id` text;--> statement-breakpoint
ALTER TABLE `tax_settings` ADD `org_public_key` text;--> statement-breakpoint
CREATE INDEX `tax_logs_tenant_time` ON `tax_send_logs` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `tax_logs_invoice` ON `tax_send_logs` (`invoice_id`);