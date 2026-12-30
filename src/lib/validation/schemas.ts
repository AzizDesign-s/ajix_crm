import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import "./issue-text";
import { ACTIVITY_STATUSES, ACTIVITY_TYPES, CURRENCIES, LEAD_PRIORITIES, TAX_CATEGORIES } from "@/config/site";

/* ------------------------------ primitives -------------------------------- */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const text = (max = 200) => z.preprocess(blank, z.string().trim().max(max).optional().nullable());
export const requiredText = (max = 200, min = 1) => z.string().trim().min(min, "This field is required").max(max);
export const email = z.preprocess(
  blank,
  z.string().trim().toLowerCase().email("Enter a valid email address").max(254).optional().nullable(),
);
export const phone = z.preprocess(
  blank,
  z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()\-]{7,20}$/, "Enter a valid phone number")
    .transform(normalizePhone)
    .optional()
    .nullable(),
);
export const url = z.preprocess((v) => {
  const b = blank(v);
  if (typeof b === "string" && !/^https?:\/\//i.test(b)) return `https://${b}`;
  return b;
}, z.string().trim().url("Enter a valid URL").max(300).optional().nullable());
export const uuid = z.preprocess(blank, z.string().uuid().optional().nullable());
export const requiredUuid = z.string().uuid("Select a value");
export const money = z.preprocess(
  blank,
  z.coerce
    .number({ message: "Enter a valid number" })
    .min(0, "Must be zero or greater")
    .max(999999999999)
    .multipleOf(0.01)
    .optional()
    .nullable(),
);
export const percent = z.preprocess(blank, z.coerce.number().min(0).max(100).optional().nullable());
export const intRange = (min: number, max: number) =>
  z.preprocess(blank, z.coerce.number().int().min(min).max(max).optional().nullable());
export const date = z.preprocess(
  blank,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
    .optional()
    .nullable(),
);
export const datetime = z.preprocess(
  blank,
  z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date and time")
    .optional()
    .nullable(),
);
export const bool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === "1", z.boolean());
export const currency = z.enum(CURRENCIES).default("AED");
export const customFields = z.record(z.string(), z.unknown()).optional();

/* -------------------------------- CRM forms -------------------------------- */

export const leadSchema = z.object({
  first_name: requiredText(100),
  last_name: text(100),
  email,
  phone,
  whatsapp: phone,
  company_name: text(200),
  job_title: text(120),
  website: url,
  status_id: uuid,
  source_id: uuid,
  campaign_id: uuid,
  priority: z.enum(LEAD_PRIORITIES).default("medium"),
  score: intRange(0, 100),
  estimated_value: money,
  currency,
  city: text(100),
  country: text(100),
  next_follow_up_at: datetime,
  description: text(5000),
  owner_id: uuid,
  custom_fields: customFields,
});

export const contactSchema = z.object({
  first_name: requiredText(100),
  last_name: text(100),
  email,
  phone,
  whatsapp: phone,
  job_title: text(120),
  department: text(120),
  company_id: uuid,
  preferred_channel: z.preprocess(blank, z.enum(["email", "phone", "whatsapp", "none"]).optional().nullable()),
  do_not_contact: bool.default(false),
  extra_emails: z.string().trim().max(2750).nullish(),
  extra_phones: z.string().trim().max(350).nullish(),
  owner_id: uuid,
  custom_fields: customFields,
});

export const companySchema = z.object({
  name: requiredText(200),
  legal_name: text(200),
  industry: text(120),
  website: url,
  email,
  phone,
  size_range: z.preprocess(
    blank,
    z.enum(["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"]).optional().nullable(),
  ),
  segment: text(80),
  annual_revenue: money,
  tax_registration_number: z.preprocess(
    blank,
    z
      .string()
      .trim()
      .regex(/^[0-9A-Za-z-]{5,30}$/, "Enter a valid registration number")
      .optional()
      .nullable(),
  ),
  address: z.string().trim().max(500).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  country: z.string().trim().max(100).optional().nullable(),
  billing_address: z.string().trim().max(500).optional().nullable(),
  billing_city: z.string().trim().max(100).optional().nullable(),
  billing_country: z.string().trim().max(100).optional().nullable(),
  shipping_address: z.string().trim().max(500).optional().nullable(),
  shipping_city: z.string().trim().max(100).optional().nullable(),
  shipping_country: z.string().trim().max(100).optional().nullable(),
  description: text(5000),
  owner_id: uuid,
  custom_fields: customFields,
});

export const dealSchema = z.object({
  name: requiredText(200),
  pipeline_id: requiredUuid,
  stage_id: requiredUuid,
  value: money,
  currency,
  probability: intRange(0, 100),
  expected_close_date: date,
  contact_id: uuid,
  company_id: uuid,
  description: text(5000),
  owner_id: uuid,
  custom_fields: customFields,
});

export const productSchema = z.object({
  item_type: z.enum(["product", "service"]).default("product"),
  name: requiredText(200),
  sku: z.preprocess(
    blank,
    z
      .string()
      .trim()
      .max(60)
      .regex(/^[\w.\-/]+$/, "Letters, numbers, - _ . / only")
      .optional()
      .nullable(),
  ),
  description: text(2000),
  category_id: uuid,
  unit_price: z.coerce.number({ message: "Enter a valid number" }).min(0).max(999999999999).multipleOf(0.01),
  currency,
  tax_rate: z.coerce.number().min(0).max(100).default(5),
  tax_category: z.enum(TAX_CATEGORIES).default("standard"),
  unit: requiredText(30),
  max_discount_percent: percent,
  status: z.enum(["active", "inactive"]).default("active"),
  custom_fields: customFields,
});

export const activitySchema = z
  .object({
    type: z.enum(ACTIVITY_TYPES),
    subject: requiredText(300),
    description: text(5000),
    status: z.enum(ACTIVITY_STATUSES).default("open"),
    priority: z.enum(LEAD_PRIORITIES).default("medium"),
    due_at: datetime,
    start_at: datetime,
    end_at: datetime,
    all_day: bool.default(false),
    location: text(300),
    direction: z.preprocess(blank, z.enum(["inbound", "outbound"]).optional().nullable()),
    outcome: text(1000),
    duration_minutes: intRange(0, 1440),
    recurrence: z.preprocess(blank, z.enum(["daily", "weekly", "monthly"]).optional().nullable()),
    recurrence_until: date,
    owner_id: uuid,
    lead_id: uuid,
    contact_id: uuid,
    company_id: uuid,
    deal_id: uuid,
    quotation_id: uuid,
  })
  .refine((v) => !v.start_at || !v.end_at || Date.parse(v.end_at) >= Date.parse(v.start_at), {
    message: "End must be after start",
    path: ["end_at"],
  });

export const noteSchema = z.object({
  body: requiredText(20000),
  entity: z.enum(["lead", "contact", "company", "deal", "quotation"]),
  entity_id: requiredUuid,
});

export const quotationItemSchema = z.object({
  product_id: uuid,
  item_type: z.enum(["product", "service", "custom"]).default("custom"),
  name: requiredText(300),
  description: text(2000),
  quantity: z.coerce.number().positive("Quantity must be greater than zero").max(9999999).multipleOf(0.001),
  unit: text(30),
  unit_price: z.coerce.number().min(0).max(999999999999).multipleOf(0.01),
  discount_percent: z.coerce.number().min(0).max(100).default(0),
  tax_rate: z.coerce.number().min(0).max(100).default(0),
  tax_category: z.enum(TAX_CATEGORIES).default("standard"),
});

export const quotationSchema = z.object({
  title: requiredText(200),
  deal_id: uuid,
  contact_id: uuid,
  company_id: uuid,
  currency,
  issue_date: date,
  valid_until: date,
  terms: text(10000),
  customer_notes: text(5000),
  internal_notes: text(5000),
  items: z.array(quotationItemSchema).min(1, "Add at least one line item.").max(200),
});

export const convertLeadSchema = z
  .object({
    contact_mode: z.enum(["new", "existing"]),
    contact_id: uuid,
    company_mode: z.enum(["none", "new", "existing"]),
    company_id: uuid,
    company_name: text(200),
    create_deal: bool.default(false),
    deal_name: text(200),
    deal_value: money,
    pipeline_id: uuid,
    stage_id: uuid,
    expected_close_date: date,
  })
  .refine((v) => v.contact_mode === "new" || Boolean(v.contact_id), {
    message: "Select a contact",
    path: ["contact_id"],
  })
  .refine((v) => v.company_mode !== "existing" || Boolean(v.company_id), {
    message: "Select a company",
    path: ["company_id"],
  })
  // Without these two the forecast counts a deal of nothing, due never.
  .refine((v) => !v.create_deal || Number(v.deal_value) > 0, {
    message: "This field is required",
    path: ["deal_value"],
  })
  .refine((v) => !v.create_deal || Boolean(v.expected_close_date), {
    message: "This field is required",
    path: ["expected_close_date"],
  });

/* ------------------------------ Organization ------------------------------ */

export const organizationProfileSchema = z.object({
  name: requiredText(160, 2),
  industry: text(120),
  contact_name: text(120),
  contact_email: email,
  contact_phone: phone,
  website: url,
  city: text(100),
  address: text(500),
  tax_registration_number: text(30),
  timezone: requiredText(60),
  currency,
  default_locale: z.enum(["en", "ar"]),
});

export const organizationSettingsSchema = z
  .object({
    fiscal_year_start_month: z.coerce.number().int().min(1).max(12),
    date_format: z.enum(["dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"]),
    vat_enabled: bool,
    default_rate: z.coerce.number().min(0).max(100),
    tax_label: requiredText(20),
    approval_required: bool,
    validity_days: z.coerce.number().int().min(1).max(365),
    prefix: z
      .string()
      .trim()
      .regex(/^[A-Z0-9-]{1,10}$/, "Use 1–10 uppercase letters, digits or -"),
    default_terms: text(10000),
    business_start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    business_end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    business_days: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length),
  })
  .refine((settings) => settings.business_start < settings.business_end, {
    path: ["business_end"],
    message: "Closing time must be after opening time.",
  });

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  full_name: text(120),
  role_id: requiredUuid,
  team_id: uuid,
});

export const teamSchema = z.object({
  name: requiredText(80),
  description: text(300),
  leader_id: uuid,
  department_id: uuid,
});

export const customFieldSchema = z.object({
  entity: z.enum(["lead", "contact", "company", "deal", "product"]),
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,40}$/, "Lowercase letters, digits and underscores; start with a letter"),
  label: requiredText(80),
  label_ar: text(80),
  field_type: z.enum([
    "text",
    "textarea",
    "number",
    "currency",
    "date",
    "boolean",
    "select",
    "multiselect",
    "email",
    "phone",
    "url",
  ]),
  options: text(2000),
  is_required: bool.default(false),
});

export const emailTemplateSchema = z.object({
  name: requiredText(120),
  category: z.enum(["general", "follow_up", "quotation", "welcome", "other"]),
  subject: requiredText(200),
  body: requiredText(20000),
});

export const composeEmailSchema = z.object({
  to: z.string().trim().toLowerCase().email("Enter a valid email address"),
  subject: requiredText(200),
  body: requiredText(20000),
  template_id: uuid,
  lead_id: uuid,
  contact_id: uuid,
  deal_id: uuid,
});

export const webFormSchema = z.object({
  name: requiredText(120),
  allowed_origins: text(2000),
  default_owner_id: uuid,
  campaign_id: uuid,
  success_message: requiredText(300),
});

const campaignDate = z.preprocess(blank, z.iso.date().optional().nullable());

export const campaignSchema = z
  .object({
    name: requiredText(160),
    channel: z.enum(["meta", "google", "email", "website", "event", "referral", "other"]),
    status: z.enum(["draft", "active", "paused", "completed"]),
    budget: money,
    starts_on: campaignDate,
    ends_on: campaignDate,
    utm_campaign: text(120),
  })
  .refine((value) => !value.starts_on || !value.ends_on || value.starts_on <= value.ends_on, {
    message: "End date must be on or after the start date",
    path: ["ends_on"],
  });

export const metaPageSchema = z.object({
  page_id: z
    .string()
    .trim()
    .regex(/^\d{5,25}$/, "Enter the numeric Facebook Page ID"),
  page_name: text(160),
  access_token: requiredText(1000, 20),
  form_ids: text(1000),
  default_owner_id: uuid,
  campaign_id: uuid,
});

export const automationConditionSchema = z.object({
  field: z.enum([
    "source_key",
    "status_key",
    "priority",
    "score",
    "estimated_value",
    "value",
    "owner_id",
    "stage_id",
    "pipeline_id",
    "total",
  ]),
  operator: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "is_empty", "is_not_empty"]),
  value: z.string().max(200).optional(),
});

export const automationActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("assign_owner"), user_id: z.string().uuid() }),
  z.object({
    type: z.literal("create_task"),
    subject: requiredText(300),
    due_in_hours: z.coerce.number().int().min(0).max(8760),
    priority: z.enum(LEAD_PRIORITIES).default("medium"),
  }),
  z.object({ type: z.literal("notify"), title: requiredText(200), body: z.string().max(1000).optional() }),
  z.object({ type: z.literal("send_email"), template_id: z.string().uuid() }),
  z.object({
    type: z.literal("update_field"),
    field: z.enum(["priority", "score", "status_key", "probability"]),
    value: requiredText(60),
  }),
  z.object({ type: z.literal("add_tag"), tag_id: z.string().uuid() }),
]);

export const automationSchema = z.object({
  name: requiredText(120),
  description: text(500),
  trigger_event: z.enum([
    "lead.created",
    "lead.assigned",
    "lead.status_changed",
    "deal.created",
    "deal.stage_changed",
    "quotation.approved",
    "task.overdue",
  ]),
  conditions: z.array(automationConditionSchema).max(10),
  actions: z.array(automationActionSchema).min(1, "Add at least one action").max(10),
  is_active: bool,
  max_runs_per_hour: z.coerce.number().int().min(1).max(5000).default(200),
});

export const supportTicketSchema = z.object({
  subject: requiredText(200, 3),
  category: z.enum(["general", "billing", "technical", "account", "feature_request", "bug"]),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  body: requiredText(10000),
});

export const profileSchema = z.object({
  full_name: requiredText(120),
  phone,
  locale: z.enum(["en", "ar"]),
  timezone: requiredText(60),
  theme: z.enum(["light", "dark", "system"]),
});

export const passwordSchema = z
  .object({
    password: z
      .string()
      .min(10, "Use at least 10 characters")
      .max(128)
      .regex(/[A-Za-z]/, "Include at least one letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });

/** Changing a password while signed in also needs the current one. */
export const changePasswordSchema = z.intersection(z.object({ current: z.string().min(1).max(200) }), passwordSchema);

/* -------------------------------- Platform -------------------------------- */

export const provisionSchema = z.object({
  name: requiredText(160, 2),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "Lowercase letters, digits and hyphens (2–63)"),
  industry: text(120),
  contact_name: text(120),
  contact_email: email,
  contact_phone: phone,
  city: text(100),
  country: z.string().trim().length(2).default("AE"),
  timezone: requiredText(60),
  currency,
  default_locale: z.enum(["en", "ar"]),
  package_version_id: requiredUuid,
  mode: z.enum(["trial", "active"]),
  billing_cycle: z.enum(["monthly", "annual"]),
  price: money,
  extra_modules: z.array(z.string()).default([]),
  owner_email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  owner_name: text(120),
});

export const packageSchema = z.object({
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,40}$/),
  name: requiredText(80),
  tier: z.enum(["starter", "professional", "enterprise", "custom"]),
  description: text(500),
  is_available: bool,
});

export const packageVersionSchema = z.object({
  currency,
  monthly_price: money,
  annual_price: money,
  user_limit: intRange(1, 100000),
  storage_limit_mb: intRange(1, 10000000),
  trial_days: z.coerce.number().int().min(0).max(365),
  notes: text(500),
  modules: z.record(z.string(), z.enum(["included", "optional", "none"])),
  publish: bool,
});

export const invoiceItemSchema = z.object({
  description: requiredText(300),
  quantity: z.coerce.number().positive().max(100000),
  unit_price: z.coerce.number().min(0).max(999999999).multipleOf(0.01),
  discount_amount: z.coerce.number().min(0).default(0),
  tax_rate: z.coerce.number().min(0).max(100).default(5),
});

export const invoiceSchema = z.object({
  organization_id: requiredUuid,
  currency,
  issue_date: date,
  due_date: date,
  notes: text(2000),
  issue: bool,
  items: z.array(invoiceItemSchema).min(1).max(50),
});

export const paymentSchema = z.object({
  amount: z.coerce.number().positive().multipleOf(0.01),
  method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]),
  reference: text(120),
  paid_on: date,
  notes: text(500),
});

export const announcementSchema = z.object({
  title: requiredText(160),
  body: requiredText(5000),
  title_ar: text(160),
  body_ar: text(5000),
  kind: z.enum(["general", "maintenance", "subscription", "feature"]),
  audience: z.enum(["global", "organization"]),
  organization_id: uuid,
  starts_at: datetime,
  ends_at: datetime,
  is_published: bool,
});

export const platformInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  full_name: text(120),
  platform_role_id: requiredUuid,
});

export const supportAccessRequestSchema = z.object({
  organization_id: requiredUuid,
  ticket_id: uuid,
  reason: requiredText(1000, 10),
  modules: z.array(z.string()).min(1),
  duration_hours: z.coerce.number().int().min(1).max(72),
});

export type LeadInput = z.infer<typeof leadSchema>;
export type QuotationInput = z.infer<typeof quotationSchema>;
export type AutomationInput = z.infer<typeof automationSchema>;
