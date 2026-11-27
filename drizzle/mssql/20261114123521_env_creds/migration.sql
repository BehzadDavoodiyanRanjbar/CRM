CREATE TABLE [tax_env_creds] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[env] nvarchar(12) NOT NULL,
	[api_url] nvarchar(300),
	[key_id] nvarchar(100),
	[private_key_enc] nvarchar(max),
	[public_key_pem] nvarchar(max),
	[org_key_id] nvarchar(100),
	[org_public_key] nvarchar(max),
	[key_created_at] datetime2,
	[updated_at] datetime2 NOT NULL,
	CONSTRAINT [tax_env_creds_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
ALTER TABLE [invoices] ADD [send_env] nvarchar(12);--> statement-breakpoint
ALTER TABLE [tax_env_creds] ADD CONSTRAINT [tax_env_creds_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
CREATE UNIQUE INDEX [tax_env_creds_uq] ON [tax_env_creds] ([tenant_id],[env]);