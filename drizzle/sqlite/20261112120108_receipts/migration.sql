CREATE TABLE `receipt_allocations` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`receipt_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`amount` integer NOT NULL,
	CONSTRAINT `fk_receipt_allocations_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_receipt_allocations_receipt_id_receipts_id_fk` FOREIGN KEY (`receipt_id`) REFERENCES `receipts`(`id`),
	CONSTRAINT `fk_receipt_allocations_invoice_id_invoices_id_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`)
);
--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`date_jalali` text NOT NULL,
	`date_gregorian` text NOT NULL,
	`amount` integer NOT NULL,
	`method` text DEFAULT 'TRANSFER' NOT NULL,
	`ref_no` text,
	`notes` text,
	`created_by_id` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_receipts_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_receipts_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`)
);
--> statement-breakpoint
CREATE INDEX `receipt_alloc_receipt` ON `receipt_allocations` (`receipt_id`);--> statement-breakpoint
CREATE INDEX `receipt_alloc_invoice` ON `receipt_allocations` (`invoice_id`);--> statement-breakpoint
CREATE INDEX `receipts_tenant_customer` ON `receipts` (`tenant_id`,`customer_id`);