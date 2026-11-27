CREATE TABLE `independence_declarations` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`year` integer NOT NULL,
	`project_id` text,
	`has_conflict` integer DEFAULT false NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_independence_declarations_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_independence_declarations_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`),
	CONSTRAINT `fk_independence_declarations_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `project_allocations` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`planned_minutes` integer NOT NULL,
	CONSTRAINT `fk_project_allocations_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_project_allocations_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_allocations_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE TABLE `qc_reviews` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`year` integer NOT NULL,
	`item_key` text NOT NULL,
	`status` text NOT NULL,
	`note` text,
	`by_id` text NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_qc_reviews_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
CREATE TABLE `reminder_log` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`dedup_key` text NOT NULL,
	`kind` text NOT NULL,
	`user_id` text NOT NULL,
	`channels` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_reminder_log_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
CREATE TABLE `signature_requests` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`kind` text NOT NULL,
	`ref_id` text NOT NULL,
	`title` text NOT NULL,
	`payload_json` text NOT NULL,
	`doc_hash` text NOT NULL,
	`signer_name` text NOT NULL,
	`signer_email` text,
	`signer_mobile` text,
	`token_hash` text NOT NULL,
	`code_hash` text,
	`code_expires_at` integer,
	`code_attempts` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`signed_at` integer,
	`signed_ip` text,
	`signed_agent` text,
	`signed_channel` text,
	`expires_at` integer NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_signature_requests_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
CREATE TABLE `time_entries` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`work_date` text NOT NULL,
	`minutes` integer NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_time_entries_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_time_entries_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_time_entries_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
ALTER TABLE `projects` ADD `budget_minutes` integer;--> statement-breakpoint
ALTER TABLE `tenants` ADD `reminder_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `mobile` text;--> statement-breakpoint
ALTER TABLE `users` ADD `totp_secret_enc` text;--> statement-breakpoint
ALTER TABLE `users` ADD `totp_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `hourly_rate_rial` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `weekly_minutes` integer;--> statement-breakpoint
CREATE INDEX `indep_tenant` ON `independence_declarations` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `indep_user` ON `independence_declarations` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `project_alloc_unique` ON `project_allocations` (`project_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `project_alloc_tenant` ON `project_allocations` (`tenant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `qc_reviews_unique` ON `qc_reviews` (`tenant_id`,`year`,`item_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `reminder_log_key` ON `reminder_log` (`tenant_id`,`dedup_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `signature_token` ON `signature_requests` (`token_hash`);--> statement-breakpoint
CREATE INDEX `signature_tenant` ON `signature_requests` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `signature_ref` ON `signature_requests` (`ref_id`);--> statement-breakpoint
CREATE INDEX `time_entries_tenant` ON `time_entries` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `time_entries_project` ON `time_entries` (`project_id`);--> statement-breakpoint
CREATE INDEX `time_entries_user` ON `time_entries` (`user_id`);