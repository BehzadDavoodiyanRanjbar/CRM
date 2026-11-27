CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`amount_rial` integer NOT NULL,
	`paid_date` text NOT NULL,
	`method` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `payments_tenant_project` ON `payments` (`tenant_id`,`project_id`);--> statement-breakpoint
ALTER TABLE `projects` ADD `fee_rial` integer;