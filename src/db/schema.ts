// دو دیتابیس: SQLite (توسعه/تست) و SQL Server (واقعی) از روی همین تعریف؛ ببینید dsl.ts. «enum»ها رشته‌اند (با Zod کنترل می‌شوند) و JSON به‌صورت متن ذخیره می‌شود.
import { big, bool, index, int, real, str, table, ts, uniqueIndex } from './dsl';

const pk = () => str('id', 36).notNull().primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () => ts('created_at').notNull().$defaultFn(() => new Date());
const tenantRef = () => str('tenant_id', 36).notNull().references(() => tenants.id);

/** Pending free-trial sign-ups: the firm is created only after the e-mail link is confirmed. Only a hash of the token is stored. */
export const signupRequests = table('signup_requests', {
  id: pk(),
  tokenHash: str('token_hash', 450).notNull().unique(),
  email: str('email').notNull(),
  phone: str('phone').notNull(),
  payloadJson: str('payload_json').notNull(),
  expiresAt: ts('expires_at').notNull(),
  /** تأیید موبایل با پیامک (فقط وقتی سرویس پیامک تنظیم باشد): هش کد، انقضا، زمان آخرین ارسال، تعداد تلاش ناموفق */
  smsHash: str('sms_hash'), smsExpiresAt: ts('sms_expires_at'), smsSentAt: ts('sms_sent_at'),
  smsAttempts: int('sms_attempts').notNull().default(0), phoneVerified: bool('phone_verified').notNull().default(false),
  createdAt: createdAt(),
});

export const tenants = table('tenants', {
  id: pk(),
  name: str('name').notNull(),
  slug: str('slug', 450).notNull().unique(),
  active: bool('active').notNull().default(true),
  /** JSON { "<weightGroup>": number }; empty object = default weights */
  weightsJson: str('weights_json').notNull().default('{}'),
  /** JSON { host, port, secure, user, passEnc, from } — mail server of this firm; password encrypted (see src/lib/mail.ts) */
  smtpJson: str('smtp_json').notNull().default('{}'),
  /** free trial: access ends at this time (null = not a trial / converted to a normal account) */
  trialEndsAt: ts('trial_ends_at'),
  signupPhone: str('signup_phone'), signupEmail: str('signup_email'),
  /** تنظیمات یادآوری و اتوماسیون (JSON) */
  reminderJson: str('reminder_json').notNull().default('{}'),
  createdAt: createdAt(),
});

export const users = table('users', {
  id: pk(),
  tenantId: str('tenant_id', 36).references(() => tenants.id), // null only for PLATFORM_ADMIN
  username: str('username', 450).notNull().unique(),
  passwordHash: str('password_hash').notNull(),
  fullName: str('full_name').notNull(),
  role: str('role').notNull(), // PLATFORM_ADMIN | FIRM_MANAGER | SUPERVISOR | STAFF | CLIENT
  jobRole: str('job_role'),
  email: str('email'),
  /** only for CLIENT users: the customer whose data they may see */
  customerId: str('customer_id'),
  permsJson: str('perms_json'), // دسترسی‌های اختصاصی کارمند: {"grant":[...],"deny":[...]}؛ خالی = فقط طبق نقش
  active: bool('active').notNull().default(true),
  /** موبایل (برای پیامک یادآوری) */
  mobile: str('mobile', 20),
  /** ورود دومرحله‌ای: کلید رمزنگاری‌شده و وضعیت فعال بودن */
  totpSecretEnc: str('totp_secret_enc'), totpEnabled: bool('totp_enabled').notNull().default(false),
  /** نرخ ساعتی (ریال) و ظرفیت کار هفتگی (دقیقه) برای سودآوری و بار کاری */
  hourlyRateRial: big('hourly_rate_rial'), weeklyMinutes: int('weekly_minutes'),
  createdAt: createdAt(),
}, (t) => [index('users_tenant').on(t.tenantId)]);

export const teams = table('teams', {
  id: pk(), tenantId: tenantRef(), name: str('name', 450).notNull(),
  active: bool('active').notNull().default(true), createdAt: createdAt(),
}, (t) => [uniqueIndex('teams_tenant_name').on(t.tenantId, t.name), index('teams_tenant').on(t.tenantId)]);

export const teamMembers = table('team_members', {
  id: pk(), tenantId: tenantRef(),
  teamId: str('team_id', 36).notNull().references(() => teams.id, { onDelete: 'cascade' }),
  userId: str('user_id', 36).notNull().references(() => users.id, { onDelete: 'cascade' }),
  isSupervisor: bool('is_supervisor').notNull().default(false),
}, (t) => [uniqueIndex('team_members_unique').on(t.teamId, t.userId), index('team_members_tenant').on(t.tenantId)]);

export const customers = table('customers', {
  id: pk(), tenantId: tenantRef(), name: str('name').notNull(), nationalId: str('national_id'),
  economicCode: str('economic_code'), phone: str('phone'), address: str('address'), createdAt: createdAt(),
  /** مشخصات خریدار برای صورتحساب الکترونیک: ۱ حقیقی، ۲ حقوقی، ۳ مشارکت مدنی، ۴ اتباع غیرایرانی */
  personType: int('person_type'), postalCode: str('postal_code'), branchCode: str('branch_code'), passportNo: str('passport_no'),
  /** برای چاپ صورتحساب */
  city: str('city', 100), province: str('province', 100), regNo: str('reg_no', 40),
}, (t) => [index('customers_tenant').on(t.tenantId)]);

export const contacts = table('contacts', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  name: str('name').notNull(), position: str('position'), phone: str('phone'), email: str('email'),
}, (t) => [index('contacts_tenant').on(t.tenantId)]);

export const customerNotes = table('customer_notes', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  authorId: str('author_id').notNull(), text: str('text').notNull(), createdAt: createdAt(),
}, (t) => [index('customer_notes_tenant').on(t.tenantId)]);

export const dossiers = table('dossiers', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  type: str('type').notNull(), // ACCOUNTING | AUDIT | INSURANCE | TAX | OTHER
  title: str('title').notNull(), createdAt: createdAt(),
}, (t) => [index('dossiers_tenant').on(t.tenantId)]);

export const projects = table('projects', {
  id: pk(), tenantId: tenantRef(),
  dossierId: str('dossier_id', 36).notNull().references(() => dossiers.id, { onDelete: 'cascade' }),
  year: int('year').notNull(), // Jalali fiscal year, e.g. 1403
  title: str('title').notNull(),
  startDate: str('start_date').notNull(), // Jalali "1403/01/01"
  teamId: str('team_id', 36).references(() => teams.id),
  /** حق‌الزحمه‌ی قرارداد (ریال)؛ null = ثبت نشده */
  feeRial: big('fee_rial'),
  /** بودجه‌ی زمانی پروژه (دقیقه)؛ null = ثبت نشده */
  budgetMinutes: int('budget_minutes'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('projects_dossier_year').on(t.dossierId, t.year), index('projects_tenant').on(t.tenantId)]);

/** خلاصه‌ی جلسات هر پروژه (فقط در گزارش داخلی می‌آید) */
export const projectMeetings = table('project_meetings', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  meetingDate: str('meeting_date').notNull(), // Jalali "1405/08/28"
  title: str('title').notNull(), attendees: str('attendees'), summary: str('summary').notNull(), decisions: str('decisions'),
  authorId: str('author_id').notNull(), createdAt: createdAt(),
}, (t) => [index('project_meetings_tenant').on(t.tenantId), index('project_meetings_project').on(t.projectId)]);

/** نتیجه‌گیری ویرایش‌شده‌ی گزارش رسیدگی هر پروژه (یک ردیف برای هر پروژه) */
export const projectReports = table('project_reports', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().unique().references(() => projects.id, { onDelete: 'cascade' }),
  conclusion: str('conclusion'), updatedById: str('updated_by_id').notNull(), updatedAt: ts('updated_at').notNull().$defaultFn(() => new Date()),
}, (t) => [index('project_reports_tenant').on(t.tenantId)]);

// ---- ساعت کار ----
export const timeEntries = table('time_entries', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  userId: str('user_id', 36).notNull().references(() => users.id),
  workDate: str('work_date').notNull(), // Jalali "1405/08/28"
  minutes: int('minutes').notNull(), note: str('note'),
  createdAt: createdAt(),
}, (t) => [index('time_entries_tenant').on(t.tenantId), index('time_entries_project').on(t.projectId), index('time_entries_user').on(t.userId)]);

/** ساعت برنامه‌ریزی‌شده‌ی هر نفر روی هر پروژه (زمان‌بندی نیروها) */
export const projectAllocations = table('project_allocations', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  userId: str('user_id', 36).notNull().references(() => users.id),
  plannedMinutes: int('planned_minutes').notNull(),
}, (t) => [uniqueIndex('project_alloc_unique').on(t.projectId, t.userId), index('project_alloc_tenant').on(t.tenantId)]);

// ---- کنترل کیفیت و استقلال ----
export const independenceDeclarations = table('independence_declarations', {
  id: pk(), tenantId: tenantRef(),
  userId: str('user_id', 36).notNull().references(() => users.id),
  year: int('year').notNull(), // سال شمسی
  projectId: str('project_id', 36).references(() => projects.id, { onDelete: 'cascade' }), // null = اظهار سالانه‌ی موسسه
  hasConflict: bool('has_conflict').notNull().default(false), note: str('note'),
  declaredAt: createdAt(),
}, (t) => [index('indep_tenant').on(t.tenantId), index('indep_user').on(t.userId)]);

export const qcReviews = table('qc_reviews', {
  id: pk(), tenantId: tenantRef(),
  year: int('year').notNull(), itemKey: str('item_key', 100).notNull(),
  status: str('status').notNull(), // OK | IMPROVE | NA
  note: str('note'), byId: str('by_id', 36).notNull(), updatedAt: ts('updated_at').notNull().$defaultFn(() => new Date()),
}, (t) => [uniqueIndex('qc_reviews_unique').on(t.tenantId, t.year, t.itemKey)]);

// ---- یادآوری‌ها ----
/** هر یادآوری فقط یک‌بار (کلید یکتا: نوع + مورد + کاربر + روز) */
export const reminderLog = table('reminder_log', {
  id: pk(), tenantId: tenantRef(),
  dedupKey: str('dedup_key', 300).notNull(), kind: str('kind', 50).notNull(), userId: str('user_id', 36).notNull(),
  channels: str('channels'), sentAt: createdAt(),
}, (t) => [uniqueIndex('reminder_log_key').on(t.tenantId, t.dedupKey)]);

// ---- امضای الکترونیک (کد یکبارمصرف) ----
export const signatureRequests = table('signature_requests', {
  id: pk(), tenantId: tenantRef(),
  kind: str('kind', 30).notNull(), // REPORT | CONTRACT
  refId: str('ref_id', 36).notNull(), title: str('title').notNull(),
  /** خلاصه‌ی ثابت‌شده‌ی چیزی که امضا می‌شود (برای گزارش: داده‌ی گزارش؛ برای قرارداد: مشخصات و هش فایل) */
  payloadJson: str('payload_json').notNull(), docHash: str('doc_hash', 80).notNull(),
  signerName: str('signer_name').notNull(), signerEmail: str('signer_email'), signerMobile: str('signer_mobile', 20),
  tokenHash: str('token_hash', 80).notNull(),
  codeHash: str('code_hash', 80), codeExpiresAt: ts('code_expires_at'), codeAttempts: int('code_attempts').notNull().default(0),
  status: str('status', 20).notNull().default('PENDING'), // PENDING | SIGNED | CANCELLED
  signedAt: ts('signed_at'), signedIp: str('signed_ip', 80), signedAgent: str('signed_agent', 300), signedChannel: str('signed_channel', 20),
  expiresAt: ts('expires_at').notNull(), createdById: str('created_by_id', 36).notNull(), createdAt: createdAt(),
}, (t) => [uniqueIndex('signature_token').on(t.tokenHash), index('signature_tenant').on(t.tenantId), index('signature_ref').on(t.refId)]);

// ---- template library (global rows: tenant_id null; firm templates: tenant_id set)
export const templateSets = table('template_sets', {
  id: pk(), tenantId: str('tenant_id', 36).references(() => tenants.id),
  key: str('key', 450).notNull(), name: str('name').notNull(), suggestedFor: str('suggested_for'),
  version: int('version').notNull().default(1),
  visibility: str('visibility').notNull().default('GLOBAL'), // GLOBAL | FIRM | PRIVATE
  ownerId: str('owner_id'), paramsJson: str('params_json').notNull().default('{}'), sourceFile: str('source_file'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('template_sets_key').on(t.tenantId, t.key, t.version), index('template_sets_tenant').on(t.tenantId)]);

export const templateModules = table('template_modules', {
  id: pk(), tenantId: str('tenant_id', 36).references(() => tenants.id),
  setId: str('set_id', 36).notNull().references(() => templateSets.id, { onDelete: 'cascade' }),
  code: str('code').notNull(), title: str('title').notNull(), purpose: str('purpose'), sources: str('sources'),
  procedure: str('procedure'), legalBasis: str('legal_basis'), riskNote: str('risk_note'), crossRefs: str('cross_refs'),
  columnsJson: str('columns_json').notNull().default('[]'), sortOrder: int('sort_order').notNull().default(0),
}, (t) => [index('template_modules_set').on(t.setId)]);

export const templateItems = table('template_items', {
  id: pk(), tenantId: str('tenant_id', 36).references(() => tenants.id),
  moduleId: str('module_id', 36).notNull().references(() => templateModules.id, { onDelete: 'cascade' }),
  sectionTitle: str('section_title'), sectionKind: str('section_kind').notNull().default('question'),
  kind: str('kind').notNull().default('row'), // row | module
  code: str('code'), title: str('title').notNull(), subtitle: str('subtitle'), role: str('role'), priority: str('priority'),
  plannedDay: int('planned_day'), weightGroup: str('weight_group'), controlLevel: int('control_level').notNull().default(1),
  legalRef: str('legal_ref'), extraJson: str('extra_json').notNull().default('{}'), sortOrder: int('sort_order').notNull().default(0),
}, (t) => [index('template_items_module').on(t.moduleId)]);

// ---- checklists (snapshot copies)
export const checklists = table('checklists', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().unique().references(() => projects.id, { onDelete: 'cascade' }),
  status: str('status').notNull().default('DRAFT'), // DRAFT | PUBLISHED
  createdById: str('created_by_id').notNull(), createdAt: createdAt(),
  publishedAt: ts('published_at'),
}, (t) => [index('checklists_tenant').on(t.tenantId)]);

export const checklistSections = table('checklist_sections', {
  id: pk(), tenantId: tenantRef(),
  checklistId: str('checklist_id', 36).notNull().references(() => checklists.id, { onDelete: 'cascade' }),
  title: str('title').notNull(), kind: str('kind').notNull().default('question'), sourceCode: str('source_code'),
  sortOrder: int('sort_order').notNull().default(0),
}, (t) => [index('checklist_sections_tenant').on(t.tenantId), index('checklist_sections_cl').on(t.checklistId)]);

export const checklistItems = table('checklist_items', {
  id: pk(), tenantId: tenantRef(),
  checklistId: str('checklist_id', 36).notNull().references(() => checklists.id, { onDelete: 'cascade' }),
  sectionId: str('section_id', 36).notNull().references(() => checklistSections.id),
  sortOrder: int('sort_order').notNull().default(0),
  code: str('code'), title: str('title').notNull(), subtitle: str('subtitle'), role: str('role'), priority: str('priority'),
  weightGroup: str('weight_group'), controlLevel: int('control_level').notNull().default(1), legalRef: str('legal_ref'),
  sourceTemplateItemId: str('source_template_item_id'), extraJson: str('extra_json').notNull().default('{}'),
  plannedDay: int('planned_day'), plannedDateOverride: str('planned_date_override'),
  assigneeId: str('assignee_id', 36).references(() => users.id),
  published: bool('published').notNull().default(false),
  status: str('status').notNull().default('NOT_DONE'), progress: int('progress').notNull().default(0),
  doneDate: str('done_date'), docs: str('docs'), amountRial: real('amount_rial'), mismatch: str('mismatch').notNull().default('NONE'),
  correctiveAction: str('corrective_action'), notes: str('notes'),
  supervisorApproval: str('supervisor_approval').notNull().default('PENDING'),
  managerApproval: str('manager_approval').notNull().default('PENDING'),
  riskP: int('risk_p'), riskI: int('risk_i'), riskL: int('risk_l'), riskMethod: str('risk_method'),
  /** shown to the customer in the portal (default: hidden) */
  clientVisible: bool('client_visible').notNull().default(false),
  createdAt: createdAt(), updatedAt: ts('updated_at').notNull().$defaultFn(() => new Date()),
}, (t) => [index('checklist_items_tenant').on(t.tenantId), index('checklist_items_cl').on(t.checklistId), index('checklist_items_assignee').on(t.assigneeId)]);

export const evidence = table('evidence', {
  id: pk(), tenantId: tenantRef(),
  itemId: str('item_id', 36).notNull().references(() => checklistItems.id, { onDelete: 'cascade' }),
  originalName: str('original_name').notNull(), storedName: str('stored_name').notNull(), size: int('size').notNull(),
  mime: str('mime'), uploadedById: str('uploaded_by_id').notNull(), createdAt: createdAt(),
}, (t) => [index('evidence_tenant').on(t.tenantId), index('evidence_item').on(t.itemId)]);

export const itemEvents = table('item_events', {
  id: pk(), tenantId: tenantRef(),
  itemId: str('item_id', 36).notNull().references(() => checklistItems.id, { onDelete: 'cascade' }),
  userId: str('user_id').notNull(), action: str('action').notNull(), detail: str('detail'), createdAt: createdAt(),
}, (t) => [index('item_events_tenant').on(t.tenantId), index('item_events_item').on(t.itemId)]);

// ---- customer portal: tickets, document requests, files, notifications
export const tickets = table('tickets', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  projectId: str('project_id', 36).references(() => projects.id),
  subject: str('subject').notNull(), status: str('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | CLOSED
  createdById: str('created_by_id').notNull(), createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().$defaultFn(() => new Date()),
}, (t) => [index('tickets_tenant').on(t.tenantId), index('tickets_customer').on(t.customerId)]);

export const ticketMessages = table('ticket_messages', {
  id: pk(), tenantId: tenantRef(),
  ticketId: str('ticket_id', 36).notNull().references(() => tickets.id, { onDelete: 'cascade' }),
  authorId: str('author_id').notNull(), authorKind: str('author_kind').notNull(), // CLIENT | STAFF
  body: str('body').notNull(), internal: bool('internal').notNull().default(false), // staff-only note
  createdAt: createdAt(),
}, (t) => [index('ticket_messages_tenant').on(t.tenantId), index('ticket_messages_ticket').on(t.ticketId)]);

export const docRequests = table('doc_requests', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  projectId: str('project_id', 36).references(() => projects.id),
  title: str('title').notNull(), description: str('description'), dueDate: str('due_date'),
  status: str('status').notNull().default('OPEN'), // OPEN | RECEIVED | CLOSED
  createdById: str('created_by_id').notNull(), createdAt: createdAt(),
}, (t) => [index('doc_requests_tenant').on(t.tenantId), index('doc_requests_customer').on(t.customerId)]);

export const clientFiles = table('client_files', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  ticketId: str('ticket_id', 36).references(() => tickets.id),
  requestId: str('request_id', 36).references(() => docRequests.id),
  originalName: str('original_name').notNull(), storedName: str('stored_name').notNull(), size: int('size').notNull(), mime: str('mime'),
  uploadedById: str('uploaded_by_id').notNull(), createdAt: createdAt(),
}, (t) => [index('client_files_tenant').on(t.tenantId), index('client_files_customer').on(t.customerId)]);

/** In-app notifications and the e-mail outbox in one table. */
export const notifications = table('notifications', {
  id: pk(), tenantId: tenantRef(), userId: str('user_id', 36).notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: str('kind').notNull(), subject: str('subject').notNull(), body: str('body').notNull(), link: str('link'),
  readAt: ts('read_at'),
  emailTo: str('email_to'), emailStatus: str('email_status', 450).notNull().default('NONE'), // NONE | PENDING | SENT | FAILED | SKIPPED
  emailAttempts: int('email_attempts').notNull().default(0), emailError: str('email_error'),
  createdAt: createdAt(),
}, (t) => [index('notifications_tenant').on(t.tenantId), index('notifications_user').on(t.userId), index('notifications_email').on(t.emailStatus)]);

/** دریافتی‌های پروژه (ریال). مطالبات = حق‌الزحمه‌ی پروژه − جمع دریافتی‌ها. */
export const payments = table('payments', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  amountRial: big('amount_rial').notNull(),
  paidDate: str('paid_date').notNull(), // Jalali "1403/02/05"
  method: str('method'), note: str('note'),
  createdAt: createdAt(),
}, (t) => [index('payments_tenant_project').on(t.tenantId, t.projectId)]);

/** قرارداد مشتری؛ اختیاراً به یک پروژه وصل می‌شود (مبلغ قراردادهای فعال/پایان‌یافته‌ی پروژه، حق‌الزحمه‌ی آن را می‌سازد). */
export const contracts = table('contracts', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  projectId: str('project_id', 36).references(() => projects.id),
  number: str('number', 450).notNull(), title: str('title').notNull(),
  startDate: str('start_date').notNull(), endDate: str('end_date'), // Jalali
  amountRial: big('amount_rial'),
  status: str('status').notNull().default('ACTIVE'), // ACTIVE | ENDED | CANCELLED
  notes: str('notes'),
  fileName: str('file_name'), fileStored: str('file_stored'), fileSize: int('file_size'), fileMime: str('file_mime'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('contracts_tenant_number').on(t.tenantId, t.number), index('contracts_customer').on(t.customerId), index('contracts_project').on(t.projectId)]);

/** شمارنده‌های پیاپی اسناد (مثلاً قرارداد هر سال)؛ شماره‌ی حذف‌شده‌ها هرگز دوباره استفاده نمی‌شود. */
export const counters = table('counters', {
  tenantId: str('tenant_id', 36).notNull().references(() => tenants.id),
  key: str('key', 450).notNull(), value: int('value').notNull().default(0),
}, (t) => [uniqueIndex('counters_tenant_key').on(t.tenantId, t.key)]);

// ---- صورت‌های مالی مشتری (آپلود خروجی نرم‌افزار حسابداری مشتری) ----
/** یک صورت/تراز بارگذاری‌شده برای یک پروژه (پرونده‌ی سالانه). کاربر موسسه یا خود مشتری از پورتال بارگذاری می‌کند. */
export const finStatements = table('fin_statements', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  kind: str('kind').notNull(), // TRIAL_BALANCE | BALANCE_SHEET | INCOME | CASH_FLOW | OTHER
  periodEnd: str('period_end').notNull(), // Jalali "1404/12/29"
  periodLabel: str('period_label'), // مثلاً «سال مالی ۱۴۰۴» یا «۶ ماهه»
  software: str('software'), // نام نرم‌افزار حسابداری مشتری
  fileName: str('file_name').notNull(), fileStored: str('file_stored').notNull(), fileSize: int('file_size').notNull(),
  rowCount: int('row_count').notNull().default(0),
  totalDebit: big('total_debit'), totalCredit: big('total_credit'),
  uploadedById: str('uploaded_by_id').notNull(), uploadedByClient: bool('uploaded_by_client').notNull().default(false),
  note: str('note'), createdAt: createdAt(),
}, (t) => [index('fin_statements_tenant_project').on(t.tenantId, t.projectId)]);

export const finLines = table('fin_lines', {
  id: pk(), tenantId: tenantRef(),
  statementId: str('statement_id', 36).notNull().references(() => finStatements.id, { onDelete: 'cascade' }),
  rowNo: int('row_no').notNull(),
  code: str('code'), name: str('name').notNull(),
  debit: big('debit'), credit: big('credit'),
  /** مانده‌ی خالص (بدهکار − بستانکار)؛ در صورت‌هایی که یک ستون مبلغ دارند همان مبلغ */
  amount: big('amount').notNull().default(0),
}, (t) => [index('fin_lines_statement').on(t.statementId), index('fin_lines_tenant').on(t.tenantId)]);

/** ایراد/یادداشت بررسی‌کننده روی یک ردیف (یا کل صورت)، با امکان اتصال به آیتم چک‌لیست */
export const finRemarks = table('fin_remarks', {
  id: pk(), tenantId: tenantRef(),
  statementId: str('statement_id', 36).notNull().references(() => finStatements.id, { onDelete: 'cascade' }),
  lineId: str('line_id', 36).references(() => finLines.id),
  itemId: str('item_id', 36).references(() => checklistItems.id),
  text: str('text').notNull(), status: str('status').notNull().default('OPEN'), // OPEN | RESOLVED
  authorId: str('author_id').notNull(), createdAt: createdAt(),
}, (t) => [index('fin_remarks_statement').on(t.statementId)]);

/** لینک اختصاصی و موقت برای ارسال صورت مالی توسط مشتری بدون ورود به پورتال */
export const uploadLinks = table('upload_links', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  token: str('token', 450).notNull(),
  note: str('note'), expiresAt: big('expires_at').notNull(), // epoch ms
  maxUses: int('max_uses').notNull().default(10), usedCount: int('used_count').notNull().default(0),
  revoked: bool('revoked').notNull().default(false),
  createdById: str('created_by_id').notNull(), createdAt: createdAt(),
}, (t) => [uniqueIndex('upload_links_token').on(t.token), index('upload_links_project').on(t.tenantId, t.projectId)]);


// ---- صورتحساب الکترونیک (سامانه مؤدیان) ----
/** تنظیمات مؤدیان هر موسسه (فروشنده). کلید خصوصی در مرحله‌ی ارسال، رمزنگاری‌شده ذخیره می‌شود و هیچ‌گاه به مرورگر برنمی‌گردد. */
export const taxSettings = table('tax_settings', {
  tenantId: str('tenant_id', 36).notNull().primaryKey().references(() => tenants.id),
  economicCode: str('economic_code', 20), taxMemoryId: str('tax_memory_id', 12), branchCode: str('branch_code', 20),
  env: str('env', 12).notNull().default('sandbox'), // sandbox | prod
  defaultVat: real('default_vat').notNull().default(10), // درصد؛ نیازمند تأیید با آخرین قانون
  keyId: str('key_id'), privateKeyEnc: str('private_key_enc'), publicKeyPem: str('public_key_pem'),
  apiUrl: str('api_url', 300), orgKeyId: str('org_key_id', 100), orgPublicKey: str('org_public_key'), // کلید عمومی سازمان (از GET_SERVER_INFORMATION)
  defaultSstid: str('default_sstid', 20), sellerJson: str('seller_json'), // مشخصات هویتی فروشنده برای چاپ فاکتور
  timeoutSec: int('timeout_sec').notNull().default(60), connectRetries: int('connect_retries').notNull().default(3), // تنظیمات عمومی ارتباط با سامانه
  updatedAt: ts('updated_at').notNull().$defaultFn(() => new Date()),
});

/** فهرست کالا/خدمت (شناسه‌ی ۱۳ رقمی از فهرست رسمی سازمان؛ برنامه آن را حدس نمی‌زند). */
export const taxProducts = table('tax_products', {
  id: pk(), tenantId: tenantRef(),
  sstid: str('sstid', 20).notNull(), title: str('title', 400).notNull(), mu: str('mu', 40), vatRate: real('vat_rate'),
  active: bool('active').notNull().default(true), createdAt: createdAt(),
}, (t) => [uniqueIndex('tax_products_tenant_sstid').on(t.tenantId, t.sstid)]);

/** فهرست واحدهای اندازه‌گیری مؤدیان (کد عددی رسمی ← عنوان)؛ از فایل رسمی سازمان وارد می‌شود. */
export const taxUnits = table('tax_units', {
  id: pk(), tenantId: tenantRef(),
  code: str('code', 12).notNull(), title: str('title', 200).notNull(), createdAt: createdAt(),
}, (t) => [uniqueIndex('tax_units_tenant_code').on(t.tenantId, t.code)]);

export const invoices = table('invoices', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id),
  projectId: str('project_id', 36).references(() => projects.id), contractId: str('contract_id', 36).references(() => contracts.id),
  serialNo: big('serial_no').notNull(), dateJalali: str('date_jalali', 12).notNull(), dateGregorian: str('date_gregorian', 12).notNull(), timeHM: str('time_hm', 8).notNull(),
  inty: int('inty').notNull(), inp: int('inp').notNull(), ins: int('ins').notNull(), setm: int('setm').notNull(),
  cap: big('cap'), insp: big('insp'),
  refInvoiceId: str('ref_invoice_id', 36), refTaxId: str('ref_tax_id', 40),
  tprdis: big('tprdis').notNull().default(0), tdis: big('tdis').notNull().default(0), tadis: big('tadis').notNull().default(0),
  tvam: big('tvam').notNull().default(0), todam: big('todam').notNull().default(0), tbill: big('tbill').notNull().default(0),
  extraJson: str('extra_json'), taxNo: str('tax_no', 40),
  sendStatus: str('send_status', 12).notNull().default('DRAFT'), sendUid: str('send_uid', 40), sendRef: str('send_ref'), sendError: str('send_error'), sentAt: ts('sent_at'), sendEnv: str('send_env', 12),
  superseded: bool('superseded').notNull().default(false), notes: str('notes'),
  createdById: str('created_by_id'), createdAt: createdAt(), updatedAt: ts('updated_at').notNull().$defaultFn(() => new Date()),
}, (t) => [uniqueIndex('invoices_tenant_serial').on(t.tenantId, t.serialNo), index('invoices_tenant_customer').on(t.tenantId, t.customerId)]);

export const invoiceItems = table('invoice_items', {
  id: pk(), tenantId: tenantRef(),
  invoiceId: str('invoice_id', 36).notNull().references(() => invoices.id, { onDelete: 'cascade' }),
  lineNo: int('line_no').notNull(), sstid: str('sstid', 20).notNull(), sstt: str('sstt', 400).notNull(), mu: str('mu', 40),
  am: real('am').notNull(), fee: real('fee').notNull(), dis: big('dis'), vra: real('vra').notNull(),
  odt: str('odt', 100), odr: real('odr'), odam: big('odam'), olt: str('olt', 100), olr: real('olr'), olam: big('olam'),
  prdis: big('prdis').notNull(), adis: big('adis').notNull(), vam: big('vam').notNull(), tsstam: big('tsstam').notNull(),
  refSstid: str('ref_sstid', 20), extraJson: str('extra_json'),
}, (t) => [index('invoice_items_invoice').on(t.invoiceId)]);

// ---------- دریافت‌ها (وجوه دریافتی از مشتری) و تخصیص آن‌ها به فاکتورها ----------
export const receipts = table('receipts', {
  id: pk(), tenantId: tenantRef(),
  customerId: str('customer_id', 36).notNull().references(() => customers.id),
  dateJalali: str('date_jalali', 12).notNull(), dateGregorian: str('date_gregorian', 12).notNull(),
  amount: big('amount').notNull(), method: str('method', 12).notNull().default('TRANSFER'),
  refNo: str('ref_no', 80), notes: str('notes'),
  createdById: str('created_by_id'), createdAt: createdAt(),
}, (t) => [index('receipts_tenant_customer').on(t.tenantId, t.customerId)]);

export const receiptAllocations = table('receipt_allocations', {
  id: pk(), tenantId: tenantRef(),
  receiptId: str('receipt_id', 36).notNull().references(() => receipts.id),
  invoiceId: str('invoice_id', 36).notNull().references(() => invoices.id),
  amount: big('amount').notNull(),
}, (t) => [index('receipt_alloc_receipt').on(t.receiptId), index('receipt_alloc_invoice').on(t.invoiceId)]);

// ---------- گزارش ارسال/استعلام مؤدیان (ممیزی). هرگز کلید، توکن یا متن کامل فاکتور اینجا ذخیره نمی‌شود. ----------
/** اعتبارنامه‌ی ارسال به‌ازای هر محیط (آزمایشی/واقعی): کلیدها و شناسه‌ی کلید در دو محیط یکی نیستند. */
export const taxEnvCreds = table('tax_env_creds', {
  id: pk(), tenantId: tenantRef(), env: str('env', 12).notNull(),
  apiUrl: str('api_url', 300), keyId: str('key_id', 100), privateKeyEnc: str('private_key_enc'), publicKeyPem: str('public_key_pem'),
  orgKeyId: str('org_key_id', 100), orgPublicKey: str('org_public_key'), keyCreatedAt: ts('key_created_at'),
  updatedAt: ts('updated_at').notNull().$defaultFn(() => new Date()),
}, (t) => [uniqueIndex('tax_env_creds_uq').on(t.tenantId, t.env)]);

export const taxSendLogs = table('tax_send_logs', {
  id: pk(), tenantId: tenantRef(),
  invoiceId: str('invoice_id', 36), action: str('action', 20).notNull(), uid: str('uid', 40), referenceNumber: str('reference_number', 80), requestTraceId: str('request_trace_id', 40),
  httpStatus: int('http_status'), ok: bool('ok').notNull(), message: str('message', 1200), userId: str('user_id', 36), createdAt: createdAt(),
}, (t) => [index('tax_logs_tenant_time').on(t.tenantId, t.createdAt), index('tax_logs_invoice').on(t.invoiceId)]);

// ---- مغایرت‌گیری مودیان با حسابداری ----
export const reconRuns = table('recon_runs', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: str('title', 200).notNull(),
  year: int('year').notNull(), quarter: int('quarter').notNull(),
  toleranceRial: big('tolerance_rial').notNull().default(1000), dateDays: int('date_days').notNull().default(7),
  /** [{ dataset, fileName, rows, warnings[], columns{} }] */
  filesJson: str('files_json').notNull().default('[]'),
  createdById: str('created_by_id', 36).notNull().references(() => users.id), createdAt: createdAt(),
}, (t) => [index('recon_runs_tenant').on(t.tenantId), index('recon_runs_project').on(t.projectId)]);

export const reconRows = table('recon_rows', {
  id: pk(), tenantId: tenantRef(),
  runId: str('run_id', 36).notNull().references(() => reconRuns.id, { onDelete: 'cascade' }),
  dataset: str('dataset', 20).notNull(), rowNo: int('row_no').notNull(),
  invoiceNo: str('invoice_no', 60), taxId: str('tax_id', 60), date: str('date', 10),
  cpId: str('cp_id', 30), cpName: str('cp_name', 200),
  net: big('net'), vat: big('vat'), total: big('total'),
  status: str('status', 60), subject: str('subject', 60), note: str('note', 300), kind: str('kind', 12).notNull().default('NORMAL'),
}, (t) => [index('recon_rows_run').on(t.runId), index('recon_rows_tenant').on(t.tenantId)]);

// ---- تراز مالیاتی (ساخته‌شده از تراز آزمایشی بارگذاری‌شده‌ی پروژه) ----
/** یک «تراز مالیاتی» (عملکرد سالانه). statementId عمداً بدون کلید خارجی است (مسیر حذف چندگانه در SQL Server)؛ حذف صورت، تراز وابسته را در DAL پاک می‌کند. */
export const taxBalances = table('tax_balances', {
  id: pk(), tenantId: tenantRef(),
  projectId: str('project_id', 36).notNull().references(() => projects.id, { onDelete: 'cascade' }),
  statementId: str('statement_id', 36).notNull(),
  title: str('title', 200).notNull(), year: int('year').notNull(),
  /** نرخ مالیات به صدم درصد (۲۵٪ = 2500) */
  rateBp: int('rate_bp').notNull().default(2500),
  lossCarried: big('loss_carried').notNull().default(0), withheld: big('withheld').notNull().default(0),
  /** استهلاک مالیاتی قابل قبول؛ تهی = وارد نشده */
  taxDepreciation: big('tax_depreciation'),
  /** { types:{lineId:type}, auto:{key:{on?,pct?}}, manual:[{id,label,dir,amount,note}] } */
  dataJson: str('data_json').notNull().default('{}'),
  createdById: str('created_by_id', 36).notNull().references(() => users.id), createdAt: createdAt(),
}, (t) => [index('tax_balances_tenant').on(t.tenantId), index('tax_balances_project').on(t.projectId)]);
