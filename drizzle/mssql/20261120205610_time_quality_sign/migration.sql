CREATE TABLE [independence_declarations] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[user_id] nvarchar(36) NOT NULL,
	[year] int NOT NULL,
	[project_id] nvarchar(36),
	[has_conflict] bit NOT NULL CONSTRAINT [independence_declarations_has_conflict_default] DEFAULT ((0)),
	[note] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [independence_declarations_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [project_allocations] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[user_id] nvarchar(36) NOT NULL,
	[planned_minutes] int NOT NULL,
	CONSTRAINT [project_allocations_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [qc_reviews] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[year] int NOT NULL,
	[item_key] nvarchar(100) NOT NULL,
	[status] nvarchar(max) NOT NULL,
	[note] nvarchar(max),
	[by_id] nvarchar(36) NOT NULL,
	[updated_at] datetime2 NOT NULL,
	CONSTRAINT [qc_reviews_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [reminder_log] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[dedup_key] nvarchar(300) NOT NULL,
	[kind] nvarchar(50) NOT NULL,
	[user_id] nvarchar(36) NOT NULL,
	[channels] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [reminder_log_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [signature_requests] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[kind] nvarchar(30) NOT NULL,
	[ref_id] nvarchar(36) NOT NULL,
	[title] nvarchar(max) NOT NULL,
	[payload_json] nvarchar(max) NOT NULL,
	[doc_hash] nvarchar(80) NOT NULL,
	[signer_name] nvarchar(max) NOT NULL,
	[signer_email] nvarchar(max),
	[signer_mobile] nvarchar(20),
	[token_hash] nvarchar(80) NOT NULL,
	[code_hash] nvarchar(80),
	[code_expires_at] datetime2,
	[code_attempts] int NOT NULL CONSTRAINT [signature_requests_code_attempts_default] DEFAULT ((0)),
	[status] nvarchar(20) NOT NULL CONSTRAINT [signature_requests_status_default] DEFAULT ('PENDING'),
	[signed_at] datetime2,
	[signed_ip] nvarchar(80),
	[signed_agent] nvarchar(300),
	[signed_channel] nvarchar(20),
	[expires_at] datetime2 NOT NULL,
	[created_by_id] nvarchar(36) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [signature_requests_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [time_entries] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[user_id] nvarchar(36) NOT NULL,
	[work_date] nvarchar(max) NOT NULL,
	[minutes] int NOT NULL,
	[note] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [time_entries_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
ALTER TABLE [projects] ADD [budget_minutes] int;--> statement-breakpoint
ALTER TABLE [tenants] ADD [reminder_json] nvarchar(max) NOT NULL CONSTRAINT [tenants_reminder_json_default] DEFAULT ('{}');--> statement-breakpoint
ALTER TABLE [users] ADD [mobile] nvarchar(20);--> statement-breakpoint
ALTER TABLE [users] ADD [totp_secret_enc] nvarchar(max);--> statement-breakpoint
ALTER TABLE [users] ADD [totp_enabled] bit NOT NULL CONSTRAINT [users_totp_enabled_default] DEFAULT ((0));--> statement-breakpoint
ALTER TABLE [users] ADD [hourly_rate_rial] bigint;--> statement-breakpoint
ALTER TABLE [users] ADD [weekly_minutes] int;--> statement-breakpoint
ALTER TABLE [independence_declarations] ADD CONSTRAINT [independence_declarations_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [independence_declarations] ADD CONSTRAINT [independence_declarations_user_id_users_id_fk] FOREIGN KEY ([user_id]) REFERENCES [users]([id]);--> statement-breakpoint
ALTER TABLE [independence_declarations] ADD CONSTRAINT [independence_declarations_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [project_allocations] ADD CONSTRAINT [project_allocations_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [project_allocations] ADD CONSTRAINT [project_allocations_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [project_allocations] ADD CONSTRAINT [project_allocations_user_id_users_id_fk] FOREIGN KEY ([user_id]) REFERENCES [users]([id]);--> statement-breakpoint
ALTER TABLE [qc_reviews] ADD CONSTRAINT [qc_reviews_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [reminder_log] ADD CONSTRAINT [reminder_log_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [signature_requests] ADD CONSTRAINT [signature_requests_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [time_entries] ADD CONSTRAINT [time_entries_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [time_entries] ADD CONSTRAINT [time_entries_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [time_entries] ADD CONSTRAINT [time_entries_user_id_users_id_fk] FOREIGN KEY ([user_id]) REFERENCES [users]([id]);--> statement-breakpoint
CREATE INDEX [indep_tenant] ON [independence_declarations] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [indep_user] ON [independence_declarations] ([user_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [project_alloc_unique] ON [project_allocations] ([project_id],[user_id]);--> statement-breakpoint
CREATE INDEX [project_alloc_tenant] ON [project_allocations] ([tenant_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [qc_reviews_unique] ON [qc_reviews] ([tenant_id],[year],[item_key]);--> statement-breakpoint
CREATE UNIQUE INDEX [reminder_log_key] ON [reminder_log] ([tenant_id],[dedup_key]);--> statement-breakpoint
CREATE UNIQUE INDEX [signature_token] ON [signature_requests] ([token_hash]);--> statement-breakpoint
CREATE INDEX [signature_tenant] ON [signature_requests] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [signature_ref] ON [signature_requests] ([ref_id]);--> statement-breakpoint
CREATE INDEX [time_entries_tenant] ON [time_entries] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [time_entries_project] ON [time_entries] ([project_id]);--> statement-breakpoint
CREATE INDEX [time_entries_user] ON [time_entries] ([user_id]);