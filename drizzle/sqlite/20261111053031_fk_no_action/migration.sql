PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_checklists` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL UNIQUE,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`published_at` integer,
	CONSTRAINT `checklists_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `checklists_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `__new_checklists`(`id`, `tenant_id`, `project_id`, `status`, `created_by_id`, `created_at`, `published_at`) SELECT `id`, `tenant_id`, `project_id`, `status`, `created_by_id`, `created_at`, `published_at` FROM `checklists`;--> statement-breakpoint
DROP TABLE `checklists`;--> statement-breakpoint
ALTER TABLE `__new_checklists` RENAME TO `checklists`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_signup_requests` (
	`id` text PRIMARY KEY,
	`token_hash` text NOT NULL UNIQUE,
	`email` text NOT NULL,
	`phone` text NOT NULL,
	`payload_json` text NOT NULL,
	`expires_at` integer NOT NULL,
	`sms_hash` text,
	`sms_expires_at` integer,
	`sms_sent_at` integer,
	`sms_attempts` integer DEFAULT 0 NOT NULL,
	`phone_verified` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_signup_requests`(`id`, `token_hash`, `email`, `phone`, `payload_json`, `expires_at`, `sms_hash`, `sms_expires_at`, `sms_sent_at`, `sms_attempts`, `phone_verified`, `created_at`) SELECT `id`, `token_hash`, `email`, `phone`, `payload_json`, `expires_at`, `sms_hash`, `sms_expires_at`, `sms_sent_at`, `sms_attempts`, `phone_verified`, `created_at` FROM `signup_requests`;--> statement-breakpoint
DROP TABLE `signup_requests`;--> statement-breakpoint
ALTER TABLE `__new_signup_requests` RENAME TO `signup_requests`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_tenants` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`slug` text NOT NULL UNIQUE,
	`active` integer DEFAULT true NOT NULL,
	`weights_json` text DEFAULT '{}' NOT NULL,
	`smtp_json` text DEFAULT '{}' NOT NULL,
	`trial_ends_at` integer,
	`signup_phone` text,
	`signup_email` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_tenants`(`id`, `name`, `slug`, `active`, `weights_json`, `smtp_json`, `trial_ends_at`, `signup_phone`, `signup_email`, `created_at`) SELECT `id`, `name`, `slug`, `active`, `weights_json`, `smtp_json`, `trial_ends_at`, `signup_phone`, `signup_email`, `created_at` FROM `tenants`;--> statement-breakpoint
DROP TABLE `tenants`;--> statement-breakpoint
ALTER TABLE `__new_tenants` RENAME TO `tenants`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` text PRIMARY KEY,
	`tenant_id` text,
	`username` text NOT NULL UNIQUE,
	`password_hash` text NOT NULL,
	`full_name` text NOT NULL,
	`role` text NOT NULL,
	`job_role` text,
	`email` text,
	`customer_id` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `users_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_users`(`id`, `tenant_id`, `username`, `password_hash`, `full_name`, `role`, `job_role`, `email`, `customer_id`, `active`, `created_at`) SELECT `id`, `tenant_id`, `username`, `password_hash`, `full_name`, `role`, `job_role`, `email`, `customer_id`, `active`, `created_at` FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_checklist_items` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`checklist_id` text NOT NULL,
	`section_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`code` text,
	`title` text NOT NULL,
	`subtitle` text,
	`role` text,
	`priority` text,
	`weight_group` text,
	`control_level` integer DEFAULT 1 NOT NULL,
	`legal_ref` text,
	`source_template_item_id` text,
	`extra_json` text DEFAULT '{}' NOT NULL,
	`planned_day` integer,
	`planned_date_override` text,
	`assignee_id` text,
	`published` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'NOT_DONE' NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`done_date` text,
	`docs` text,
	`amount_rial` real,
	`mismatch` text DEFAULT 'NONE' NOT NULL,
	`corrective_action` text,
	`notes` text,
	`supervisor_approval` text DEFAULT 'PENDING' NOT NULL,
	`manager_approval` text DEFAULT 'PENDING' NOT NULL,
	`risk_p` integer,
	`risk_i` integer,
	`risk_l` integer,
	`risk_method` text,
	`client_visible` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `checklist_items_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `checklist_items_checklist_id_checklists_id_fk` FOREIGN KEY (`checklist_id`) REFERENCES `checklists`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_checklist_items_section_id_checklist_sections_id_fk` FOREIGN KEY (`section_id`) REFERENCES `checklist_sections`(`id`),
	CONSTRAINT `checklist_items_assignee_id_users_id_fk` FOREIGN KEY (`assignee_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_checklist_items`(`id`, `tenant_id`, `checklist_id`, `section_id`, `sort_order`, `code`, `title`, `subtitle`, `role`, `priority`, `weight_group`, `control_level`, `legal_ref`, `source_template_item_id`, `extra_json`, `planned_day`, `planned_date_override`, `assignee_id`, `published`, `status`, `progress`, `done_date`, `docs`, `amount_rial`, `mismatch`, `corrective_action`, `notes`, `supervisor_approval`, `manager_approval`, `risk_p`, `risk_i`, `risk_l`, `risk_method`, `client_visible`, `created_at`, `updated_at`) SELECT `id`, `tenant_id`, `checklist_id`, `section_id`, `sort_order`, `code`, `title`, `subtitle`, `role`, `priority`, `weight_group`, `control_level`, `legal_ref`, `source_template_item_id`, `extra_json`, `planned_day`, `planned_date_override`, `assignee_id`, `published`, `status`, `progress`, `done_date`, `docs`, `amount_rial`, `mismatch`, `corrective_action`, `notes`, `supervisor_approval`, `manager_approval`, `risk_p`, `risk_i`, `risk_l`, `risk_method`, `client_visible`, `created_at`, `updated_at` FROM `checklist_items`;--> statement-breakpoint
DROP TABLE `checklist_items`;--> statement-breakpoint
ALTER TABLE `__new_checklist_items` RENAME TO `checklist_items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_client_files` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`ticket_id` text,
	`request_id` text,
	`original_name` text NOT NULL,
	`stored_name` text NOT NULL,
	`size` integer NOT NULL,
	`mime` text,
	`uploaded_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `client_files_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `client_files_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_client_files_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`),
	CONSTRAINT `fk_client_files_request_id_doc_requests_id_fk` FOREIGN KEY (`request_id`) REFERENCES `doc_requests`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_client_files`(`id`, `tenant_id`, `customer_id`, `ticket_id`, `request_id`, `original_name`, `stored_name`, `size`, `mime`, `uploaded_by_id`, `created_at`) SELECT `id`, `tenant_id`, `customer_id`, `ticket_id`, `request_id`, `original_name`, `stored_name`, `size`, `mime`, `uploaded_by_id`, `created_at` FROM `client_files`;--> statement-breakpoint
DROP TABLE `client_files`;--> statement-breakpoint
ALTER TABLE `__new_client_files` RENAME TO `client_files`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_contracts` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`project_id` text,
	`number` text NOT NULL,
	`title` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`amount_rial` integer,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`notes` text,
	`file_name` text,
	`file_stored` text,
	`file_size` integer,
	`file_mime` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `contracts_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `contracts_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_contracts_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_contracts`(`id`, `tenant_id`, `customer_id`, `project_id`, `number`, `title`, `start_date`, `end_date`, `amount_rial`, `status`, `notes`, `file_name`, `file_stored`, `file_size`, `file_mime`, `created_at`) SELECT `id`, `tenant_id`, `customer_id`, `project_id`, `number`, `title`, `start_date`, `end_date`, `amount_rial`, `status`, `notes`, `file_name`, `file_stored`, `file_size`, `file_mime`, `created_at` FROM `contracts`;--> statement-breakpoint
DROP TABLE `contracts`;--> statement-breakpoint
ALTER TABLE `__new_contracts` RENAME TO `contracts`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_doc_requests` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`project_id` text,
	`title` text NOT NULL,
	`description` text,
	`due_date` text,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `doc_requests_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `doc_requests_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_doc_requests_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_doc_requests`(`id`, `tenant_id`, `customer_id`, `project_id`, `title`, `description`, `due_date`, `status`, `created_by_id`, `created_at`) SELECT `id`, `tenant_id`, `customer_id`, `project_id`, `title`, `description`, `due_date`, `status`, `created_by_id`, `created_at` FROM `doc_requests`;--> statement-breakpoint
DROP TABLE `doc_requests`;--> statement-breakpoint
ALTER TABLE `__new_doc_requests` RENAME TO `doc_requests`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_fin_remarks` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`statement_id` text NOT NULL,
	`line_id` text,
	`item_id` text,
	`text` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`author_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fin_remarks_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fin_remarks_statement_id_fin_statements_id_fk` FOREIGN KEY (`statement_id`) REFERENCES `fin_statements`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_fin_remarks_line_id_fin_lines_id_fk` FOREIGN KEY (`line_id`) REFERENCES `fin_lines`(`id`),
	CONSTRAINT `fk_fin_remarks_item_id_checklist_items_id_fk` FOREIGN KEY (`item_id`) REFERENCES `checklist_items`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_fin_remarks`(`id`, `tenant_id`, `statement_id`, `line_id`, `item_id`, `text`, `status`, `author_id`, `created_at`) SELECT `id`, `tenant_id`, `statement_id`, `line_id`, `item_id`, `text`, `status`, `author_id`, `created_at` FROM `fin_remarks`;--> statement-breakpoint
DROP TABLE `fin_remarks`;--> statement-breakpoint
ALTER TABLE `__new_fin_remarks` RENAME TO `fin_remarks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_tickets` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`project_id` text,
	`subject` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `tickets_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `tickets_customer_id_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_tickets_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_tickets`(`id`, `tenant_id`, `customer_id`, `project_id`, `subject`, `status`, `created_by_id`, `created_at`, `updated_at`) SELECT `id`, `tenant_id`, `customer_id`, `project_id`, `subject`, `status`, `created_by_id`, `created_at`, `updated_at` FROM `tickets`;--> statement-breakpoint
DROP TABLE `tickets`;--> statement-breakpoint
ALTER TABLE `__new_tickets` RENAME TO `tickets`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
DROP INDEX IF EXISTS `checklists_project_id_unique`;--> statement-breakpoint
DROP INDEX IF EXISTS `signup_requests_token_hash_unique`;--> statement-breakpoint
DROP INDEX IF EXISTS `tenants_slug_unique`;--> statement-breakpoint
DROP INDEX IF EXISTS `users_username_unique`;--> statement-breakpoint
CREATE INDEX `checklists_tenant` ON `checklists` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `users_tenant` ON `users` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `checklist_items_tenant` ON `checklist_items` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `checklist_items_cl` ON `checklist_items` (`checklist_id`);--> statement-breakpoint
CREATE INDEX `checklist_items_assignee` ON `checklist_items` (`assignee_id`);--> statement-breakpoint
CREATE INDEX `client_files_tenant` ON `client_files` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `client_files_customer` ON `client_files` (`customer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `contracts_tenant_number` ON `contracts` (`tenant_id`,`number`);--> statement-breakpoint
CREATE INDEX `contracts_customer` ON `contracts` (`customer_id`);--> statement-breakpoint
CREATE INDEX `contracts_project` ON `contracts` (`project_id`);--> statement-breakpoint
CREATE INDEX `doc_requests_tenant` ON `doc_requests` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `doc_requests_customer` ON `doc_requests` (`customer_id`);--> statement-breakpoint
CREATE INDEX `fin_remarks_statement` ON `fin_remarks` (`statement_id`);--> statement-breakpoint
CREATE INDEX `tickets_tenant` ON `tickets` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `tickets_customer` ON `tickets` (`customer_id`);