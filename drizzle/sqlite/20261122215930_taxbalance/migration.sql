CREATE TABLE `tax_balances` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`statement_id` text NOT NULL,
	`title` text NOT NULL,
	`year` integer NOT NULL,
	`rate_bp` integer DEFAULT 2500 NOT NULL,
	`loss_carried` integer DEFAULT 0 NOT NULL,
	`withheld` integer DEFAULT 0 NOT NULL,
	`tax_depreciation` integer,
	`data_json` text DEFAULT '{}' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_tax_balances_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_tax_balances_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_tax_balances_created_by_id_users_id_fk` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `tax_balances_tenant` ON `tax_balances` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `tax_balances_project` ON `tax_balances` (`project_id`);