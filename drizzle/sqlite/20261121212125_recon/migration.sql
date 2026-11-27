CREATE TABLE `recon_rows` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`run_id` text NOT NULL,
	`dataset` text NOT NULL,
	`row_no` integer NOT NULL,
	`invoice_no` text,
	`tax_id` text,
	`date` text,
	`cp_id` text,
	`cp_name` text,
	`net` integer,
	`vat` integer,
	`total` integer,
	`status` text,
	`subject` text,
	`note` text,
	`kind` text DEFAULT 'NORMAL' NOT NULL,
	CONSTRAINT `fk_recon_rows_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_recon_rows_run_id_recon_runs_id_fk` FOREIGN KEY (`run_id`) REFERENCES `recon_runs`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recon_runs` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`title` text NOT NULL,
	`year` integer NOT NULL,
	`quarter` integer NOT NULL,
	`tolerance_rial` integer DEFAULT 1000 NOT NULL,
	`date_days` integer DEFAULT 7 NOT NULL,
	`files_json` text DEFAULT '[]' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_recon_runs_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_recon_runs_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_recon_runs_created_by_id_users_id_fk` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `recon_rows_run` ON `recon_rows` (`run_id`);--> statement-breakpoint
CREATE INDEX `recon_rows_tenant` ON `recon_rows` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `recon_runs_tenant` ON `recon_runs` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `recon_runs_project` ON `recon_runs` (`project_id`);