CREATE TABLE `fin_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`statement_id` text NOT NULL,
	`row_no` integer NOT NULL,
	`code` text,
	`name` text NOT NULL,
	`debit` integer,
	`credit` integer,
	`amount` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`statement_id`) REFERENCES `fin_statements`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fin_lines_statement` ON `fin_lines` (`statement_id`);--> statement-breakpoint
CREATE INDEX `fin_lines_tenant` ON `fin_lines` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `fin_remarks` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`statement_id` text NOT NULL,
	`line_id` text,
	`item_id` text,
	`text` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`author_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`statement_id`) REFERENCES `fin_statements`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`line_id`) REFERENCES `fin_lines`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`item_id`) REFERENCES `checklist_items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fin_remarks_statement` ON `fin_remarks` (`statement_id`);--> statement-breakpoint
CREATE TABLE `fin_statements` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`period_end` text NOT NULL,
	`period_label` text,
	`software` text,
	`file_name` text NOT NULL,
	`file_stored` text NOT NULL,
	`file_size` integer NOT NULL,
	`row_count` integer DEFAULT 0 NOT NULL,
	`total_debit` integer,
	`total_credit` integer,
	`uploaded_by_id` text NOT NULL,
	`uploaded_by_client` integer DEFAULT false NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fin_statements_tenant_project` ON `fin_statements` (`tenant_id`,`project_id`);