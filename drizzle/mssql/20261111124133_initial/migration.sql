CREATE TABLE [checklist_items] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[checklist_id] nvarchar(36) NOT NULL,
	[section_id] nvarchar(36) NOT NULL,
	[sort_order] int NOT NULL CONSTRAINT [checklist_items_sort_order_default] DEFAULT ((0)),
	[code] nvarchar(max),
	[title] nvarchar(max) NOT NULL,
	[subtitle] nvarchar(max),
	[role] nvarchar(max),
	[priority] nvarchar(max),
	[weight_group] nvarchar(max),
	[control_level] int NOT NULL CONSTRAINT [checklist_items_control_level_default] DEFAULT ((1)),
	[legal_ref] nvarchar(max),
	[source_template_item_id] nvarchar(max),
	[extra_json] nvarchar(max) NOT NULL CONSTRAINT [checklist_items_extra_json_default] DEFAULT ('{}'),
	[planned_day] int,
	[planned_date_override] nvarchar(max),
	[assignee_id] nvarchar(36),
	[published] bit NOT NULL CONSTRAINT [checklist_items_published_default] DEFAULT ((0)),
	[status] nvarchar(max) NOT NULL CONSTRAINT [checklist_items_status_default] DEFAULT ('NOT_DONE'),
	[progress] int NOT NULL CONSTRAINT [checklist_items_progress_default] DEFAULT ((0)),
	[done_date] nvarchar(max),
	[docs] nvarchar(max),
	[amount_rial] float,
	[mismatch] nvarchar(max) NOT NULL CONSTRAINT [checklist_items_mismatch_default] DEFAULT ('NONE'),
	[corrective_action] nvarchar(max),
	[notes] nvarchar(max),
	[supervisor_approval] nvarchar(max) NOT NULL CONSTRAINT [checklist_items_supervisor_approval_default] DEFAULT ('PENDING'),
	[manager_approval] nvarchar(max) NOT NULL CONSTRAINT [checklist_items_manager_approval_default] DEFAULT ('PENDING'),
	[risk_p] int,
	[risk_i] int,
	[risk_l] int,
	[risk_method] nvarchar(max),
	[client_visible] bit NOT NULL CONSTRAINT [checklist_items_client_visible_default] DEFAULT ((0)),
	[created_at] datetime2 NOT NULL,
	[updated_at] datetime2 NOT NULL,
	CONSTRAINT [checklist_items_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [checklist_sections] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[checklist_id] nvarchar(36) NOT NULL,
	[title] nvarchar(max) NOT NULL,
	[kind] nvarchar(max) NOT NULL CONSTRAINT [checklist_sections_kind_default] DEFAULT ('question'),
	[source_code] nvarchar(max),
	[sort_order] int NOT NULL CONSTRAINT [checklist_sections_sort_order_default] DEFAULT ((0)),
	CONSTRAINT [checklist_sections_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [checklists] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[status] nvarchar(max) NOT NULL CONSTRAINT [checklists_status_default] DEFAULT ('DRAFT'),
	[created_by_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	[published_at] datetime2,
	CONSTRAINT [checklists_pkey] PRIMARY KEY([id]),
	CONSTRAINT [checklists_project_id_key] UNIQUE([project_id])
);
--> statement-breakpoint
CREATE TABLE [client_files] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[ticket_id] nvarchar(36),
	[request_id] nvarchar(36),
	[original_name] nvarchar(max) NOT NULL,
	[stored_name] nvarchar(max) NOT NULL,
	[size] int NOT NULL,
	[mime] nvarchar(max),
	[uploaded_by_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [client_files_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [contacts] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[name] nvarchar(max) NOT NULL,
	[position] nvarchar(max),
	[phone] nvarchar(max),
	[email] nvarchar(max),
	CONSTRAINT [contacts_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [contracts] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36),
	[number] nvarchar(450) NOT NULL,
	[title] nvarchar(max) NOT NULL,
	[start_date] nvarchar(max) NOT NULL,
	[end_date] nvarchar(max),
	[amount_rial] bigint,
	[status] nvarchar(max) NOT NULL CONSTRAINT [contracts_status_default] DEFAULT ('ACTIVE'),
	[notes] nvarchar(max),
	[file_name] nvarchar(max),
	[file_stored] nvarchar(max),
	[file_size] int,
	[file_mime] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [contracts_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [counters] (
	[tenant_id] nvarchar(36) NOT NULL,
	[key] nvarchar(450) NOT NULL,
	[value] int NOT NULL CONSTRAINT [counters_value_default] DEFAULT ((0))
);
--> statement-breakpoint
CREATE TABLE [customer_notes] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[author_id] nvarchar(max) NOT NULL,
	[text] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [customer_notes_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [customers] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[name] nvarchar(max) NOT NULL,
	[national_id] nvarchar(max),
	[economic_code] nvarchar(max),
	[phone] nvarchar(max),
	[address] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [customers_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [doc_requests] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36),
	[title] nvarchar(max) NOT NULL,
	[description] nvarchar(max),
	[due_date] nvarchar(max),
	[status] nvarchar(max) NOT NULL CONSTRAINT [doc_requests_status_default] DEFAULT ('OPEN'),
	[created_by_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [doc_requests_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [dossiers] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[type] nvarchar(max) NOT NULL,
	[title] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [dossiers_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [evidence] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[item_id] nvarchar(36) NOT NULL,
	[original_name] nvarchar(max) NOT NULL,
	[stored_name] nvarchar(max) NOT NULL,
	[size] int NOT NULL,
	[mime] nvarchar(max),
	[uploaded_by_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [evidence_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [fin_lines] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[statement_id] nvarchar(36) NOT NULL,
	[row_no] int NOT NULL,
	[code] nvarchar(max),
	[name] nvarchar(max) NOT NULL,
	[debit] bigint,
	[credit] bigint,
	[amount] bigint NOT NULL CONSTRAINT [fin_lines_amount_default] DEFAULT ((0)),
	CONSTRAINT [fin_lines_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [fin_remarks] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[statement_id] nvarchar(36) NOT NULL,
	[line_id] nvarchar(36),
	[item_id] nvarchar(36),
	[text] nvarchar(max) NOT NULL,
	[status] nvarchar(max) NOT NULL CONSTRAINT [fin_remarks_status_default] DEFAULT ('OPEN'),
	[author_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [fin_remarks_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [fin_statements] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[kind] nvarchar(max) NOT NULL,
	[period_end] nvarchar(max) NOT NULL,
	[period_label] nvarchar(max),
	[software] nvarchar(max),
	[file_name] nvarchar(max) NOT NULL,
	[file_stored] nvarchar(max) NOT NULL,
	[file_size] int NOT NULL,
	[row_count] int NOT NULL CONSTRAINT [fin_statements_row_count_default] DEFAULT ((0)),
	[total_debit] bigint,
	[total_credit] bigint,
	[uploaded_by_id] nvarchar(max) NOT NULL,
	[uploaded_by_client] bit NOT NULL CONSTRAINT [fin_statements_uploaded_by_client_default] DEFAULT ((0)),
	[note] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [fin_statements_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [item_events] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[item_id] nvarchar(36) NOT NULL,
	[user_id] nvarchar(max) NOT NULL,
	[action] nvarchar(max) NOT NULL,
	[detail] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [item_events_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [notifications] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[user_id] nvarchar(36) NOT NULL,
	[kind] nvarchar(max) NOT NULL,
	[subject] nvarchar(max) NOT NULL,
	[body] nvarchar(max) NOT NULL,
	[link] nvarchar(max),
	[read_at] datetime2,
	[email_to] nvarchar(max),
	[email_status] nvarchar(450) NOT NULL CONSTRAINT [notifications_email_status_default] DEFAULT ('NONE'),
	[email_attempts] int NOT NULL CONSTRAINT [notifications_email_attempts_default] DEFAULT ((0)),
	[email_error] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [notifications_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [payments] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[amount_rial] bigint NOT NULL,
	[paid_date] nvarchar(max) NOT NULL,
	[method] nvarchar(max),
	[note] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [payments_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [projects] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[dossier_id] nvarchar(36) NOT NULL,
	[year] int NOT NULL,
	[title] nvarchar(max) NOT NULL,
	[start_date] nvarchar(max) NOT NULL,
	[team_id] nvarchar(36),
	[fee_rial] bigint,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [projects_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [signup_requests] (
	[id] nvarchar(36),
	[token_hash] nvarchar(450) NOT NULL,
	[email] nvarchar(max) NOT NULL,
	[phone] nvarchar(max) NOT NULL,
	[payload_json] nvarchar(max) NOT NULL,
	[expires_at] datetime2 NOT NULL,
	[sms_hash] nvarchar(max),
	[sms_expires_at] datetime2,
	[sms_sent_at] datetime2,
	[sms_attempts] int NOT NULL CONSTRAINT [signup_requests_sms_attempts_default] DEFAULT ((0)),
	[phone_verified] bit NOT NULL CONSTRAINT [signup_requests_phone_verified_default] DEFAULT ((0)),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [signup_requests_pkey] PRIMARY KEY([id]),
	CONSTRAINT [signup_requests_token_hash_key] UNIQUE([token_hash])
);
--> statement-breakpoint
CREATE TABLE [team_members] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[team_id] nvarchar(36) NOT NULL,
	[user_id] nvarchar(36) NOT NULL,
	[is_supervisor] bit NOT NULL CONSTRAINT [team_members_is_supervisor_default] DEFAULT ((0)),
	CONSTRAINT [team_members_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [teams] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[name] nvarchar(450) NOT NULL,
	[active] bit NOT NULL CONSTRAINT [teams_active_default] DEFAULT ((1)),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [teams_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [template_items] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36),
	[module_id] nvarchar(36) NOT NULL,
	[section_title] nvarchar(max),
	[section_kind] nvarchar(max) NOT NULL CONSTRAINT [template_items_section_kind_default] DEFAULT ('question'),
	[kind] nvarchar(max) NOT NULL CONSTRAINT [template_items_kind_default] DEFAULT ('row'),
	[code] nvarchar(max),
	[title] nvarchar(max) NOT NULL,
	[subtitle] nvarchar(max),
	[role] nvarchar(max),
	[priority] nvarchar(max),
	[planned_day] int,
	[weight_group] nvarchar(max),
	[control_level] int NOT NULL CONSTRAINT [template_items_control_level_default] DEFAULT ((1)),
	[legal_ref] nvarchar(max),
	[extra_json] nvarchar(max) NOT NULL CONSTRAINT [template_items_extra_json_default] DEFAULT ('{}'),
	[sort_order] int NOT NULL CONSTRAINT [template_items_sort_order_default] DEFAULT ((0)),
	CONSTRAINT [template_items_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [template_modules] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36),
	[set_id] nvarchar(36) NOT NULL,
	[code] nvarchar(max) NOT NULL,
	[title] nvarchar(max) NOT NULL,
	[purpose] nvarchar(max),
	[sources] nvarchar(max),
	[procedure] nvarchar(max),
	[legal_basis] nvarchar(max),
	[risk_note] nvarchar(max),
	[cross_refs] nvarchar(max),
	[columns_json] nvarchar(max) NOT NULL CONSTRAINT [template_modules_columns_json_default] DEFAULT ('[]'),
	[sort_order] int NOT NULL CONSTRAINT [template_modules_sort_order_default] DEFAULT ((0)),
	CONSTRAINT [template_modules_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [template_sets] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36),
	[key] nvarchar(450) NOT NULL,
	[name] nvarchar(max) NOT NULL,
	[suggested_for] nvarchar(max),
	[version] int NOT NULL CONSTRAINT [template_sets_version_default] DEFAULT ((1)),
	[visibility] nvarchar(max) NOT NULL CONSTRAINT [template_sets_visibility_default] DEFAULT ('GLOBAL'),
	[owner_id] nvarchar(max),
	[params_json] nvarchar(max) NOT NULL CONSTRAINT [template_sets_params_json_default] DEFAULT ('{}'),
	[source_file] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [template_sets_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [tenants] (
	[id] nvarchar(36),
	[name] nvarchar(max) NOT NULL,
	[slug] nvarchar(450) NOT NULL,
	[active] bit NOT NULL CONSTRAINT [tenants_active_default] DEFAULT ((1)),
	[weights_json] nvarchar(max) NOT NULL CONSTRAINT [tenants_weights_json_default] DEFAULT ('{}'),
	[smtp_json] nvarchar(max) NOT NULL CONSTRAINT [tenants_smtp_json_default] DEFAULT ('{}'),
	[trial_ends_at] datetime2,
	[signup_phone] nvarchar(max),
	[signup_email] nvarchar(max),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [tenants_pkey] PRIMARY KEY([id]),
	CONSTRAINT [tenants_slug_key] UNIQUE([slug])
);
--> statement-breakpoint
CREATE TABLE [ticket_messages] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[ticket_id] nvarchar(36) NOT NULL,
	[author_id] nvarchar(max) NOT NULL,
	[author_kind] nvarchar(max) NOT NULL,
	[body] nvarchar(max) NOT NULL,
	[internal] bit NOT NULL CONSTRAINT [ticket_messages_internal_default] DEFAULT ((0)),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [ticket_messages_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [tickets] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[customer_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36),
	[subject] nvarchar(max) NOT NULL,
	[status] nvarchar(max) NOT NULL CONSTRAINT [tickets_status_default] DEFAULT ('OPEN'),
	[created_by_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	[updated_at] datetime2 NOT NULL,
	CONSTRAINT [tickets_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [upload_links] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36) NOT NULL,
	[project_id] nvarchar(36) NOT NULL,
	[token] nvarchar(450) NOT NULL,
	[note] nvarchar(max),
	[expires_at] bigint NOT NULL,
	[max_uses] int NOT NULL CONSTRAINT [upload_links_max_uses_default] DEFAULT ((10)),
	[used_count] int NOT NULL CONSTRAINT [upload_links_used_count_default] DEFAULT ((0)),
	[revoked] bit NOT NULL CONSTRAINT [upload_links_revoked_default] DEFAULT ((0)),
	[created_by_id] nvarchar(max) NOT NULL,
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [upload_links_pkey] PRIMARY KEY([id])
);
--> statement-breakpoint
CREATE TABLE [users] (
	[id] nvarchar(36),
	[tenant_id] nvarchar(36),
	[username] nvarchar(450) NOT NULL,
	[password_hash] nvarchar(max) NOT NULL,
	[full_name] nvarchar(max) NOT NULL,
	[role] nvarchar(max) NOT NULL,
	[job_role] nvarchar(max),
	[email] nvarchar(max),
	[customer_id] nvarchar(max),
	[active] bit NOT NULL CONSTRAINT [users_active_default] DEFAULT ((1)),
	[created_at] datetime2 NOT NULL,
	CONSTRAINT [users_pkey] PRIMARY KEY([id]),
	CONSTRAINT [users_username_key] UNIQUE([username])
);
--> statement-breakpoint
ALTER TABLE [checklist_items] ADD CONSTRAINT [checklist_items_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [checklist_items] ADD CONSTRAINT [checklist_items_checklist_id_checklists_id_fk] FOREIGN KEY ([checklist_id]) REFERENCES [checklists]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [checklist_items] ADD CONSTRAINT [checklist_items_section_id_checklist_sections_id_fk] FOREIGN KEY ([section_id]) REFERENCES [checklist_sections]([id]);--> statement-breakpoint
ALTER TABLE [checklist_items] ADD CONSTRAINT [checklist_items_assignee_id_users_id_fk] FOREIGN KEY ([assignee_id]) REFERENCES [users]([id]);--> statement-breakpoint
ALTER TABLE [checklist_sections] ADD CONSTRAINT [checklist_sections_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [checklist_sections] ADD CONSTRAINT [checklist_sections_checklist_id_checklists_id_fk] FOREIGN KEY ([checklist_id]) REFERENCES [checklists]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [checklists] ADD CONSTRAINT [checklists_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [checklists] ADD CONSTRAINT [checklists_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [client_files] ADD CONSTRAINT [client_files_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [client_files] ADD CONSTRAINT [client_files_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [client_files] ADD CONSTRAINT [client_files_ticket_id_tickets_id_fk] FOREIGN KEY ([ticket_id]) REFERENCES [tickets]([id]);--> statement-breakpoint
ALTER TABLE [client_files] ADD CONSTRAINT [client_files_request_id_doc_requests_id_fk] FOREIGN KEY ([request_id]) REFERENCES [doc_requests]([id]);--> statement-breakpoint
ALTER TABLE [contacts] ADD CONSTRAINT [contacts_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [contacts] ADD CONSTRAINT [contacts_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [contracts] ADD CONSTRAINT [contracts_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [contracts] ADD CONSTRAINT [contracts_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [contracts] ADD CONSTRAINT [contracts_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]);--> statement-breakpoint
ALTER TABLE [counters] ADD CONSTRAINT [counters_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [customer_notes] ADD CONSTRAINT [customer_notes_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [customer_notes] ADD CONSTRAINT [customer_notes_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [customers] ADD CONSTRAINT [customers_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [doc_requests] ADD CONSTRAINT [doc_requests_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [doc_requests] ADD CONSTRAINT [doc_requests_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [doc_requests] ADD CONSTRAINT [doc_requests_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]);--> statement-breakpoint
ALTER TABLE [dossiers] ADD CONSTRAINT [dossiers_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [dossiers] ADD CONSTRAINT [dossiers_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [evidence] ADD CONSTRAINT [evidence_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [evidence] ADD CONSTRAINT [evidence_item_id_checklist_items_id_fk] FOREIGN KEY ([item_id]) REFERENCES [checklist_items]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [fin_lines] ADD CONSTRAINT [fin_lines_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [fin_lines] ADD CONSTRAINT [fin_lines_statement_id_fin_statements_id_fk] FOREIGN KEY ([statement_id]) REFERENCES [fin_statements]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [fin_remarks] ADD CONSTRAINT [fin_remarks_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [fin_remarks] ADD CONSTRAINT [fin_remarks_statement_id_fin_statements_id_fk] FOREIGN KEY ([statement_id]) REFERENCES [fin_statements]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [fin_remarks] ADD CONSTRAINT [fin_remarks_line_id_fin_lines_id_fk] FOREIGN KEY ([line_id]) REFERENCES [fin_lines]([id]);--> statement-breakpoint
ALTER TABLE [fin_remarks] ADD CONSTRAINT [fin_remarks_item_id_checklist_items_id_fk] FOREIGN KEY ([item_id]) REFERENCES [checklist_items]([id]);--> statement-breakpoint
ALTER TABLE [fin_statements] ADD CONSTRAINT [fin_statements_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [fin_statements] ADD CONSTRAINT [fin_statements_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [item_events] ADD CONSTRAINT [item_events_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [item_events] ADD CONSTRAINT [item_events_item_id_checklist_items_id_fk] FOREIGN KEY ([item_id]) REFERENCES [checklist_items]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [notifications] ADD CONSTRAINT [notifications_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [notifications] ADD CONSTRAINT [notifications_user_id_users_id_fk] FOREIGN KEY ([user_id]) REFERENCES [users]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [payments] ADD CONSTRAINT [payments_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [payments] ADD CONSTRAINT [payments_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [projects] ADD CONSTRAINT [projects_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [projects] ADD CONSTRAINT [projects_dossier_id_dossiers_id_fk] FOREIGN KEY ([dossier_id]) REFERENCES [dossiers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [projects] ADD CONSTRAINT [projects_team_id_teams_id_fk] FOREIGN KEY ([team_id]) REFERENCES [teams]([id]);--> statement-breakpoint
ALTER TABLE [team_members] ADD CONSTRAINT [team_members_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [team_members] ADD CONSTRAINT [team_members_team_id_teams_id_fk] FOREIGN KEY ([team_id]) REFERENCES [teams]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [team_members] ADD CONSTRAINT [team_members_user_id_users_id_fk] FOREIGN KEY ([user_id]) REFERENCES [users]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [teams] ADD CONSTRAINT [teams_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [template_items] ADD CONSTRAINT [template_items_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [template_items] ADD CONSTRAINT [template_items_module_id_template_modules_id_fk] FOREIGN KEY ([module_id]) REFERENCES [template_modules]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [template_modules] ADD CONSTRAINT [template_modules_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [template_modules] ADD CONSTRAINT [template_modules_set_id_template_sets_id_fk] FOREIGN KEY ([set_id]) REFERENCES [template_sets]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [template_sets] ADD CONSTRAINT [template_sets_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [ticket_messages] ADD CONSTRAINT [ticket_messages_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [ticket_messages] ADD CONSTRAINT [ticket_messages_ticket_id_tickets_id_fk] FOREIGN KEY ([ticket_id]) REFERENCES [tickets]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [tickets] ADD CONSTRAINT [tickets_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [tickets] ADD CONSTRAINT [tickets_customer_id_customers_id_fk] FOREIGN KEY ([customer_id]) REFERENCES [customers]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [tickets] ADD CONSTRAINT [tickets_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]);--> statement-breakpoint
ALTER TABLE [upload_links] ADD CONSTRAINT [upload_links_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
ALTER TABLE [upload_links] ADD CONSTRAINT [upload_links_project_id_projects_id_fk] FOREIGN KEY ([project_id]) REFERENCES [projects]([id]) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE [users] ADD CONSTRAINT [users_tenant_id_tenants_id_fk] FOREIGN KEY ([tenant_id]) REFERENCES [tenants]([id]);--> statement-breakpoint
CREATE INDEX [checklist_items_tenant] ON [checklist_items] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [checklist_items_cl] ON [checklist_items] ([checklist_id]);--> statement-breakpoint
CREATE INDEX [checklist_items_assignee] ON [checklist_items] ([assignee_id]);--> statement-breakpoint
CREATE INDEX [checklist_sections_tenant] ON [checklist_sections] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [checklist_sections_cl] ON [checklist_sections] ([checklist_id]);--> statement-breakpoint
CREATE INDEX [checklists_tenant] ON [checklists] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [client_files_tenant] ON [client_files] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [client_files_customer] ON [client_files] ([customer_id]);--> statement-breakpoint
CREATE INDEX [contacts_tenant] ON [contacts] ([tenant_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [contracts_tenant_number] ON [contracts] ([tenant_id],[number]);--> statement-breakpoint
CREATE INDEX [contracts_customer] ON [contracts] ([customer_id]);--> statement-breakpoint
CREATE INDEX [contracts_project] ON [contracts] ([project_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [counters_tenant_key] ON [counters] ([tenant_id],[key]);--> statement-breakpoint
CREATE INDEX [customer_notes_tenant] ON [customer_notes] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [customers_tenant] ON [customers] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [doc_requests_tenant] ON [doc_requests] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [doc_requests_customer] ON [doc_requests] ([customer_id]);--> statement-breakpoint
CREATE INDEX [dossiers_tenant] ON [dossiers] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [evidence_tenant] ON [evidence] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [evidence_item] ON [evidence] ([item_id]);--> statement-breakpoint
CREATE INDEX [fin_lines_statement] ON [fin_lines] ([statement_id]);--> statement-breakpoint
CREATE INDEX [fin_lines_tenant] ON [fin_lines] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [fin_remarks_statement] ON [fin_remarks] ([statement_id]);--> statement-breakpoint
CREATE INDEX [fin_statements_tenant_project] ON [fin_statements] ([tenant_id],[project_id]);--> statement-breakpoint
CREATE INDEX [item_events_tenant] ON [item_events] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [item_events_item] ON [item_events] ([item_id]);--> statement-breakpoint
CREATE INDEX [notifications_tenant] ON [notifications] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [notifications_user] ON [notifications] ([user_id]);--> statement-breakpoint
CREATE INDEX [notifications_email] ON [notifications] ([email_status]);--> statement-breakpoint
CREATE INDEX [payments_tenant_project] ON [payments] ([tenant_id],[project_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [projects_dossier_year] ON [projects] ([dossier_id],[year]);--> statement-breakpoint
CREATE INDEX [projects_tenant] ON [projects] ([tenant_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [team_members_unique] ON [team_members] ([team_id],[user_id]);--> statement-breakpoint
CREATE INDEX [team_members_tenant] ON [team_members] ([tenant_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [teams_tenant_name] ON [teams] ([tenant_id],[name]);--> statement-breakpoint
CREATE INDEX [teams_tenant] ON [teams] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [template_items_module] ON [template_items] ([module_id]);--> statement-breakpoint
CREATE INDEX [template_modules_set] ON [template_modules] ([set_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [template_sets_key] ON [template_sets] ([tenant_id],[key],[version]);--> statement-breakpoint
CREATE INDEX [template_sets_tenant] ON [template_sets] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [ticket_messages_tenant] ON [ticket_messages] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [ticket_messages_ticket] ON [ticket_messages] ([ticket_id]);--> statement-breakpoint
CREATE INDEX [tickets_tenant] ON [tickets] ([tenant_id]);--> statement-breakpoint
CREATE INDEX [tickets_customer] ON [tickets] ([customer_id]);--> statement-breakpoint
CREATE UNIQUE INDEX [upload_links_token] ON [upload_links] ([token]);--> statement-breakpoint
CREATE INDEX [upload_links_project] ON [upload_links] ([tenant_id],[project_id]);--> statement-breakpoint
CREATE INDEX [users_tenant] ON [users] ([tenant_id]);