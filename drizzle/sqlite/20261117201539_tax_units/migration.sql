CREATE TABLE `tax_units` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`code` text NOT NULL,
	`title` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_tax_units_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tax_units_tenant_code` ON `tax_units` (`tenant_id`,`code`);