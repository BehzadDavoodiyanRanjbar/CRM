CREATE TABLE `invoice_items` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`line_no` integer NOT NULL,
	`sstid` text NOT NULL,
	`sstt` text NOT NULL,
	`mu` text,
	`am` real NOT NULL,
	`fee` real NOT NULL,
	`dis` integer,
	`vra` real NOT NULL,
	`odt` text,
	`odr` real,
	`odam` integer,
	`olt` text,
	`olr` real,
	`olam` integer,
	`prdis` integer NOT NULL,
	`adis` integer NOT NULL,
	`vam` integer NOT NULL,
	`tsstam` integer NOT NULL,
	`ref_sstid` text,
	`extra_json` text,
	CONSTRAINT `fk_invoice_items_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_invoice_items_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`project_id` text,
	`contract_id` text,
	`serial_no` integer NOT NULL,
	`date_jalali` text NOT NULL,
	`date_gregorian` text NOT NULL,
	`time_hm` text NOT NULL,
	`inty` integer NOT NULL,
	`inp` integer NOT NULL,
	`ins` integer NOT NULL,
	`setm` integer NOT NULL,
	`cap` integer,
	`insp` integer,
	`ref_invoice_id` text,
	`ref_tax_id` text,
	`tprdis` integer DEFAULT 0 NOT NULL,
	`tdis` integer DEFAULT 0 NOT NULL,
	`tadis` integer DEFAULT 0 NOT NULL,
	`tvam` integer DEFAULT 0 NOT NULL,
	`todam` integer DEFAULT 0 NOT NULL,
	`tbill` integer DEFAULT 0 NOT NULL,
	`extra_json` text,
	`tax_no` text,
	`send_status` text DEFAULT 'DRAFT' NOT NULL,
	`send_ref` text,
	`send_error` text,
	`sent_at` integer,
	`superseded` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_by_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_invoices_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_invoices_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`),
	CONSTRAINT `fk_invoices_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`),
	CONSTRAINT `fk_invoices_contract_id_contracts_id_fk` FOREIGN KEY (`contract_id`) REFERENCES `contracts`(`id`)
);
--> statement-breakpoint
CREATE TABLE `tax_products` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`sstid` text NOT NULL,
	`title` text NOT NULL,
	`mu` text,
	`vat_rate` real,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_tax_products_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
CREATE TABLE `tax_settings` (
	`tenant_id` text PRIMARY KEY,
	`economic_code` text,
	`tax_memory_id` text,
	`branch_code` text,
	`env` text DEFAULT 'sandbox' NOT NULL,
	`default_vat` real DEFAULT 10 NOT NULL,
	`key_id` text,
	`private_key_enc` text,
	`public_key_pem` text,
	`default_sstid` text,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_tax_settings_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
ALTER TABLE `customers` ADD `person_type` integer;--> statement-breakpoint
ALTER TABLE `customers` ADD `postal_code` text;--> statement-breakpoint
ALTER TABLE `customers` ADD `branch_code` text;--> statement-breakpoint
ALTER TABLE `customers` ADD `passport_no` text;--> statement-breakpoint
CREATE INDEX `invoice_items_invoice` ON `invoice_items` (`invoice_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_tenant_serial` ON `invoices` (`tenant_id`,`serial_no`);--> statement-breakpoint
CREATE INDEX `invoices_tenant_customer` ON `invoices` (`tenant_id`,`customer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `tax_products_tenant_sstid` ON `tax_products` (`tenant_id`,`sstid`);