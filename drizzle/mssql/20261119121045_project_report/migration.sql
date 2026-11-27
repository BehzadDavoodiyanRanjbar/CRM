CREATE TABLE [project_meetings] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[meeting_date] nvarchar(max) NOT NULL,
	[title] nvarchar(max) NOT NULL,
	[attendees] nvarchar(max),
	[summary] nvarchar(max) NOT NULL,
	[decisions] nvarchar(max),
	[author_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [project_meetings_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [project_reports] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[conclusion] nvarchar(max),
	[updated_by_id] nvarchar(max) NOT NULL,
	[updated_at] datetime2 NOT NULL,
	CONSTRAINT [project_reports_pkey] PRIMARY KEY([id]),
	CONSTRAINT [project_reports_project_id_key] UNIQUE([project_id])
);
--> statement-breakpoint
ALTER TABLE [project_meetings] ADD CONSTRAINT [project_meetings_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [project_meetings] ADD CONSTRAINT [project_meetings_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [project_reports] ADD CONSTRAINT [project_reports_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [project_reports] ADD CONSTRAINT [project_reports_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
CREATE INDEX [project_meetings_tenant] ON [project_meetings] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [project_meetings_project] ON [project_meetings] ([project_id]);--> statement-breakpoint
CREATE INDEX [project_reports_tenant] ON [project_reports] ([tenant_id]);