ALTER TABLE `tax_settings` ADD `timeout_sec` integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE `tax_settings` ADD `connect_retries` integer DEFAULT 3 NOT NULL;