CREATE TABLE [invoice_items] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[invoice_id] nvarchar(36) NOT NULL,
	[line_no] int NOT NULL,
	[sstid] nvarchar(20) NOT NULL,
	[sstt] nvarchar(400) NOT NULL,
	[mu] nvarchar(40),
	[am] float NOT NULL,
	[fee] float NOT NULL,
	[dis] bigint,
	[vra] float NOT NULL,
	[odt] nvarchar(100),
	[odr] float,
	[odam] bigint,
	[olt] nvarchar(100),
	[olr] float,
	[olam] bigint,
	[prdis] bigint NOT NULL,
	[adis] bigint NOT NULL,
	[vam] bigint NOT NULL,
	[tsstam] bigint NOT NULL,
	[ref_sstid] nvarchar(20),
	[extra_json] nvarchar(max),
	CONSTRAINT [invoice_items_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [invoices] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36),
	[contract_id] nvarchar(36),
	[serial_no] bigint NOT NULL,
	[date_jalali] nvarchar(12) NOT NULL,
	[date_gregorian] nvarchar(12) NOT NULL,
	[time_hm] nvarchar(8) NOT NULL,
	[inty] int NOT NULL,
	[inp] int NOT NULL,
	[ins] int NOT NULL,
	[setm] int NOT NULL,
	[cap] bigint,
	[insp] bigint,
	[ref_invoice_id] nvarchar(36),
	[ref_tax_id] nvarchar(40),
	[tprdis] bigint NOT NULL CONSTRAINT [invoices_tprdis_default] DEFAULT ((0)),
	[tdis] bigint NOT NULL CONSTRAINT [invoices_tdis_default] DEFAULT ((0)),
	[tadis] bigint NOT NULL CONSTRAINT [invoices_tadis_default] DEFAULT ((0)),
	[tvam] bigint NOT NULL CONSTRAINT [invoices_tvam_default] DEFAULT ((0)),
	[todam] bigint NOT NULL CONSTRAINT [invoices_todam_default] DEFAULT ((0)),
	[tbill] bigint NOT NULL CONSTRAINT [invoices_tbill_default] DEFAULT ((0)),
	[extra_json] nvarchar(max),
	[tax_no] nvarchar(40),
	[send_status] nvarchar(12) NOT NULL CONSTRAINT [invoices_send_status_default] DEFAULT ('DRAFT'),
	[send_ref] nvarchar(max),
	[send_error] nvarchar(max),
	[sent_at] datetime2,
	[superseded] bit NOT NULL CONSTRAINT [invoices_superseded_default] DEFAULT ((0)),
	[notes] nvarchar(max),
	[created_by_id] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	[updated_at] datetime2 NOT NULL,
	CONSTRAINT [invoices_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [tax_products] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[sstid] nvarchar(20) NOT NULL,
	[title] nvarchar(400) NOT NULL,
	[mu] nvarchar(40),
	[vat_rate] float,
	[active] bit NOT NULL CONSTRAINT [tax_products_active_default] DEFAULT ((1)),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [tax_products_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [tax_settings] (
	[tenant_id] nvarchar(36),
	[economic_code] nvarchar(20),
	[tax_memory_id] nvarchar(12),
	[branch_code] nvarchar(20),
	[env] nvarchar(12) NOT NULL CONSTRAINT [tax_settings_env_default] DEFAULT ('sandbox'),
	[default_vat] float NOT NULL CONSTRAINT [tax_settings_default_vat_default] DEFAULT ((10)),
	[key_id] nvarchar(max),
	[private_key_enc] nvarchar(max),
	[public_key_pem] nvarchar(max),
	[default_sstid] nvarchar(20),
	[updated_at] datetime2 NOT NULL,
	CONSTRAINT [tax_settings_pkey] PRIMARY KEY([tenant_id])
);
--> statement-breakpoint
ALTER TABLE [customers] ADD [person_type] int;--> statement-breakpoint
ALTER TABLE [customers] ADD [postal_code] nvarchar(max);--> statement-breakpoint
ALTER TABLE [customers] ADD [branch_code] nvarchar(max);--> statement-breakpoint
ALTER TABLE [customers] ADD [passport_no] nvarchar(max);--> statement-breakpoint
ALTER TABLE [invoice_items] ADD CONSTRAINT [invoice_items_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [invoice_items] ADD CONSTRAINT [invoice_items_invoice_id_invoices_id_fk] FOREIGN KEY ([invoice_id]) REFERENCES [invoices]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [invoices] ADD CONSTRAINT [invoices_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [invoices] ADD CONSTRAINT [invoices_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]);--> statement-breakpoint
ALTER TABLE [invoices] ADD CONSTRAINT [invoices_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]);--> statement-breakpoint
ALTER TABLE [invoices] ADD CONSTRAINT [invoices_contract_id_contracts_id_fk] FOREIGN KEY ([contract_id]) REFERENCES [contracts]([id]);--> statement-breakpoint
ALTER TABLE [tax_products] ADD CONSTRAINT [tax_products_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [tax_settings] ADD CONSTRAINT [tax_settings_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
CREATE INDEX [invoice_items_invoice] ON [invoice_items] ([invoice_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [invoices_tenant_serial] ON [invoices] ([tenant_id],[serial_no]);--> statement-breakpoint
CREATE INDEX [invoices_tenant_customer] ON [invoices] ([tenant_id],[customer_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [tax_products_tenant_sstid] ON [tax_products] ([tenant_id],[sstid]);