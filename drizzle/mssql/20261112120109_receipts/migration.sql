CREATE TABLE [receipt_allocations] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[receipt_id] nvarchar(36) NOT NULL,
	[invoice_id] nvarchar(36) NOT NULL,
	[amount] bigint NOT NULL,
	CONSTRAINT [receipt_allocations_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [receipts] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[date_jalali] nvarchar(12) NOT NULL,
	[date_gregorian] nvarchar(12) NOT NULL,
	[amount] bigint NOT NULL,
	[method] nvarchar(12) NOT NULL CONSTRAINT [receipts_method_default] DEFAULT ('TRANSFER'),
	[ref_no] nvarchar(80),
	[notes] nvarchar(max),
	[created_by_id] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [receipts_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
ALTER TABLE [receipt_allocations] ADD CONSTRAINT [receipt_allocations_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [receipt_allocations] ADD CONSTRAINT [receipt_allocations_receipt_id_receipts_id_fk] FOREIGN KEY ([receipt_id]) REFERENCES [receipts]([id]);--> statement-breakpoint
ALTER TABLE [receipt_allocations] ADD CONSTRAINT [receipt_allocations_invoice_id_invoices_id_fk] FOREIGN KEY ([invoice_id]) REFERENCES [invoices]([id]);--> statement-breakpoint
ALTER TABLE [receipts] ADD CONSTRAINT [receipts_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [receipts] ADD CONSTRAINT [receipts_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]);--> statement-breakpoint
CREATE INDEX [receipt_alloc_receipt] ON [receipt_allocations] ([receipt_id]);--> statement-breakpoint
CREATE INDEX [receipt_alloc_invoice] ON [receipt_allocations] ([invoice_id]);--> statement-breakpoint
CREATE INDEX [receipts_tenant_customer] ON [receipts] ([tenant_id],[customer_id]);