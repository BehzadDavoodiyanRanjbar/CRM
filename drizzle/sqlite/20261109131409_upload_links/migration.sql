CREATE TABLE `upload_links` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`token` text NOT NULL,
	`note` text,
	`expires_at` integer NOT NULL,
	`max_uses` integer DEFAULT 10 NOT NULL,
	`used_count` integer DEFAULT 0 NOT NULL,
	`revoked` integer DEFAULT false NOT NULL,
	`created_by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `upload_links_token` ON `upload_links` (`token`);--> statement-breakpoint
CREATE INDEX `upload_links_project` ON `upload_links` (`tenant_id`,`project_id`);