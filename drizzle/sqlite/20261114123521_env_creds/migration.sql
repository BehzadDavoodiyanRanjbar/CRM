CREATE TABLE `tax_env_creds` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`env` text NOT NULL,
	`api_url` text,
	`key_id` text,
	`private_key_enc` text,
	`public_key_pem` text,
	`org_key_id` text,
	`org_public_key` text,
	`key_created_at` integer,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_tax_env_creds_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
ALTER TABLE `invoices` ADD `send_env` text;--> statement-breakpoint
CREATE UNIQUE INDEX `tax_env_creds_uq` ON `tax_env_creds` (`tenant_id`,`env`);