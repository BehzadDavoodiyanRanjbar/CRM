CREATE TABLE `checklist_items` (
	`id` text PRIMARY KEY NOT NULL,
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
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`checklist_id`) REFERENCES `checklists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`section_id`) REFERENCES `checklist_sections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assignee_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `checklist_items_tenant` ON `checklist_items` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `checklist_items_cl` ON `checklist_items` (`checklist_id`);--> statement-breakpoint
CREATE INDEX `checklist_items_assignee` ON `checklist_items` (`assignee_id`);--> statement-breakpoint
CREATE TABLE `checklist_sections` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`checklist_id` text NOT NULL,
	`title` text NOT NULL,
	`kind` text DEFAULT 'question' NOT NULL,
	`source_code` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`checklist_id`) REFERENCES `checklists`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `checklist_sections_tenant` ON `checklist_sections` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `checklist_sections_cl` ON `checklist_sections` (`checklist_id`);--> statement-breakpoint
CREATE TABLE `checklists` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`published_at` integer,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checklists_project_id_unique` ON `checklists` (`project_id`);--> statement-breakpoint
CREATE INDEX `checklists_tenant` ON `checklists` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`name` text NOT NULL,
	`position` text,
	`phone` text,
	`email` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `contacts_tenant` ON `contacts` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `customer_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`author_id` text NOT NULL,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `customer_notes_tenant` ON `customer_notes` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`national_id` text,
	`economic_code` text,
	`phone` text,
	`address` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `customers_tenant` ON `customers` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `dossiers` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `dossiers_tenant` ON `dossiers` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`original_name` text NOT NULL,
	`stored_name` text NOT NULL,
	`size` integer NOT NULL,
	`mime` text,
	`uploaded_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `checklist_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `evidence_tenant` ON `evidence` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `evidence_item` ON `evidence` (`item_id`);--> statement-breakpoint
CREATE TABLE `item_events` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`user_id` text NOT NULL,
	`action` text NOT NULL,
	`detail` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `checklist_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `item_events_tenant` ON `item_events` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `item_events_item` ON `item_events` (`item_id`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`dossier_id` text NOT NULL,
	`year` integer NOT NULL,
	`title` text NOT NULL,
	`start_date` text NOT NULL,
	`team_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`dossier_id`) REFERENCES `dossiers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_dossier_year` ON `projects` (`dossier_id`,`year`);--> statement-breakpoint
CREATE INDEX `projects_tenant` ON `projects` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `team_members` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`team_id` text NOT NULL,
	`user_id` text NOT NULL,
	`is_supervisor` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_members_unique` ON `team_members` (`team_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `team_members_tenant` ON `team_members` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `teams` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teams_tenant_name` ON `teams` (`tenant_id`,`name`);--> statement-breakpoint
CREATE INDEX `teams_tenant` ON `teams` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `template_items` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`module_id` text NOT NULL,
	`section_title` text,
	`section_kind` text DEFAULT 'question' NOT NULL,
	`kind` text DEFAULT 'row' NOT NULL,
	`code` text,
	`title` text NOT NULL,
	`subtitle` text,
	`role` text,
	`priority` text,
	`planned_day` integer,
	`weight_group` text,
	`control_level` integer DEFAULT 1 NOT NULL,
	`legal_ref` text,
	`extra_json` text DEFAULT '{}' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `template_modules`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `template_items_module` ON `template_items` (`module_id`);--> statement-breakpoint
CREATE TABLE `template_modules` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`set_id` text NOT NULL,
	`code` text NOT NULL,
	`title` text NOT NULL,
	`purpose` text,
	`sources` text,
	`procedure` text,
	`legal_basis` text,
	`risk_note` text,
	`cross_refs` text,
	`columns_json` text DEFAULT '[]' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`set_id`) REFERENCES `template_sets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `template_modules_set` ON `template_modules` (`set_id`);--> statement-breakpoint
CREATE TABLE `template_sets` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`suggested_for` text,
	`version` integer DEFAULT 1 NOT NULL,
	`visibility` text DEFAULT 'GLOBAL' NOT NULL,
	`owner_id` text,
	`params_json` text DEFAULT '{}' NOT NULL,
	`source_file` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `template_sets_key` ON `template_sets` (`tenant_id`,`key`,`version`);--> statement-breakpoint
CREATE INDEX `template_sets_tenant` ON `template_sets` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `tenants` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`weights_json` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenants_slug_unique` ON `tenants` (`slug`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`full_name` text NOT NULL,
	`role` text NOT NULL,
	`job_role` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `users_tenant` ON `users` (`tenant_id`);