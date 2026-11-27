CREATE TABLE [tax_units] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[code] nvarchar(12) NOT NULL,
	[title] nvarchar(200) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [tax_units_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
ALTER TABLE [tax_units] ADD CONSTRAINT [tax_units_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
CREATE UNIQUE INDEX [tax_units_tenant_code] ON [tax_units] ([tenant_id],[code]);