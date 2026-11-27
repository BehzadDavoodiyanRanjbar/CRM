CREATE TABLE [tax_send_logs] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[invoice_id] nvarchar(36),
	[action] nvarchar(20) NOT NULL,
	[uid] nvarchar(40),
	[reference_number] nvarchar(80),
	[request_trace_id] nvarchar(40),
	[http_status] int,
	[ok] bit NOT NULL,
	[message] nvarchar(1200),
	[user_id] nvarchar(36),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [tax_send_logs_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
ALTER TABLE [invoices] ADD [send_uid] nvarchar(40);--> statement-breakpoint
ALTER TABLE [tax_settings] ADD [api_url] nvarchar(300);--> statement-breakpoint
ALTER TABLE [tax_settings] ADD [org_key_id] nvarchar(100);--> statement-breakpoint
ALTER TABLE [tax_settings] ADD [org_public_key] nvarchar(max);--> statement-breakpoint
ALTER TABLE [tax_send_logs] ADD CONSTRAINT [tax_send_logs_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
CREATE INDEX [tax_logs_tenant_time] ON [tax_send_logs] ([tenant_id],[created_at]);--> statement-breakpoint
CREATE INDEX [tax_logs_invoice] ON [tax_send_logs] ([invoice_id]);