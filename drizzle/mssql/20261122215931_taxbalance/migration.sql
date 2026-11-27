CREATE TABLE [tax_balances] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[statement_id] nvarchar(36) NOT NULL,
	[title] nvarchar(200) NOT NULL,
	[year] int NOT NULL,
	[rate_bp] int NOT NULL CONSTRAINT [tax_balances_rate_bp_default] DEFAULT ((2500)),
	[loss_carried] bigint NOT NULL CONSTRAINT [tax_balances_loss_carried_default] DEFAULT ((0)),
	[withheld] bigint NOT NULL CONSTRAINT [tax_balances_withheld_default] DEFAULT ((0)),
	[tax_depreciation] bigint,
	[data_json] nvarchar(max) NOT NULL CONSTRAINT [tax_balances_data_json_default] DEFAULT ('{}'),
	[created_by_id] nvarchar(36) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [tax_balances_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
ALTER TABLE [tax_balances] ADD CONSTRAINT [tax_balances_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [tax_balances] ADD CONSTRAINT [tax_balances_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [tax_balances] ADD CONSTRAINT [tax_balances_created_by_id_users_id_fk] FOREIGN KEY ([created_by_id]) REFERENCES [users]([id]);--> statement-breakpoint
CREATE INDEX [tax_balances_tenant] ON [tax_balances] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [tax_balances_project] ON [tax_balances] ([project_id]);