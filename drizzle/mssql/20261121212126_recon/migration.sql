CREATE TABLE [recon_rows] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[run_id] nvarchar(36) NOT NULL,
	[dataset] nvarchar(20) NOT NULL,
	[row_no] int NOT NULL,
	[invoice_no] nvarchar(60),
	[tax_id] nvarchar(60),
	[date] nvarchar(10),
	[cp_id] nvarchar(30),
	[cp_name] nvarchar(200),
	[net] bigint,
	[vat] bigint,
	[total] bigint,
	[status] nvarchar(60),
	[subject] nvarchar(60),
	[note] nvarchar(300),
	[kind] nvarchar(12) NOT NULL CONSTRAINT [recon_rows_kind_default] DEFAULT ('NORMAL'),
	CONSTRAINT [recon_rows_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [recon_runs] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[title] nvarchar(200) NOT NULL,
	[year] int NOT NULL,
	[quarter] int NOT NULL,
	[tolerance_rial] bigint NOT NULL CONSTRAINT [recon_runs_tolerance_rial_default] DEFAULT ((1000)),
	[date_days] int NOT NULL CONSTRAINT [recon_runs_date_days_default] DEFAULT ((7)),
	[files_json] nvarchar(max) NOT NULL CONSTRAINT [recon_runs_files_json_default] DEFAULT ('[]'),
	[created_by_id] nvarchar(36) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [recon_runs_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
ALTER TABLE [recon_rows] ADD CONSTRAINT [recon_rows_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [recon_rows] ADD CONSTRAINT [recon_rows_run_id_recon_runs_id_fk] FOREIGN KEY ([run_id]) REFERENCES [recon_runs]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [recon_runs] ADD CONSTRAINT [recon_runs_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [recon_runs] ADD CONSTRAINT [recon_runs_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [recon_runs] ADD CONSTRAINT [recon_runs_created_by_id_users_id_fk] FOREIGN KEY ([created_by_id]) REFERENCES [users]([id]);--> statement-breakpoint
CREATE INDEX [recon_rows_run] ON [recon_rows] ([run_id]);--> statement-breakpoint
CREATE INDEX [recon_rows_tenant] ON [recon_rows] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [recon_runs_tenant] ON [recon_runs] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [recon_runs_project] ON [recon_runs] ([project_id]);