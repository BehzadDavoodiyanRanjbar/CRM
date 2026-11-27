CREATE TABLE `project_meetings` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`meeting_date` text NOT NULL,
	`title` text NOT NULL,
	`attendees` text,
	`summary` text NOT NULL,
	`decisions` text,
	`author_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_project_meetings_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_project_meetings_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `project_reports` (
	`id` text PRIMARY KEY,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL UNIQUE,
	`conclusion` text,
	`updated_by_id` text NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_project_reports_tenant_id_tenants_id_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`),
	CONSTRAINT `fk_project_reports_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `project_meetings_tenant` ON `project_meetings` (`tenant_id`);--> statement-breakpoint
CREATE INDEX `project_meetings_project` ON `project_meetings` (`project_id`);--> statement-breakpoint
CREATE INDEX `project_reports_tenant` ON `project_reports` (`tenant_id`);