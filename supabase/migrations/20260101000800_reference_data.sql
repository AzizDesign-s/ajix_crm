-- AJIX CRM — 0800 Reference data required in every environment: module
-- registry, permission catalogue, platform roles, default settings.
-- Commercial packages and prices are NOT seeded here (see supabase/seed.sql
-- for development data); production packages are created in the Super Admin
-- portal.

insert into public.modules (key, name, name_ar, description, category, sort_order) values
  ('dashboard', 'Dashboard', 'لوحة التحكم', 'Personalised sales dashboard.', 'system', 1),
  ('team', 'Team Management', 'إدارة الفريق', 'Users, teams, departments and invitations.', 'system', 2),
  ('roles', 'Roles & Permissions', 'الأدوار والصلاحيات', 'Role presets, custom roles and record scopes.', 'system', 3),
  ('settings', 'Organization Settings', 'إعدادات المؤسسة', 'Company profile, branding, localisation and configuration.', 'system', 4),
  ('leads', 'Lead Management', 'إدارة العملاء المحتملين', 'Capture, qualify and convert leads.', 'base', 5),
  ('contacts', 'Contacts', 'جهات الاتصال', 'People you do business with.', 'base', 6),
  ('companies', 'Companies & Accounts', 'الشركات والحسابات', 'Organizations you sell to.', 'base', 7),
  ('deals', 'Deals', 'الصفقات', 'Opportunities with value and forecast.', 'base', 8),
  ('pipelines', 'Sales Pipeline', 'مسار المبيعات', 'Configurable stages and Kanban.', 'base', 9),
  ('products', 'Products & Services', 'المنتجات والخدمات', 'Reusable catalogue for deals and quotations.', 'base', 10),
  ('quotations', 'Quotations', 'عروض الأسعار', 'Versioned quotations with approval workflow and PDF.', 'base', 11),
  ('activities', 'Activities & Tasks', 'الأنشطة والمهام', 'Tasks, calls, meetings and follow-ups.', 'base', 12),
  ('calendar', 'Calendar', 'التقويم', 'Month, week, day and agenda views.', 'base', 13),
  ('communication', 'Communication', 'التواصل', 'Email, call and WhatsApp logging.', 'base', 14),
  ('reports', 'Reports & Analytics', 'التقارير والتحليلات', 'Sales, pipeline and activity reports.', 'base', 15),
  ('marketing', 'Marketing & Lead Capture', 'التسويق واستقطاب العملاء', 'Meta Lead Ads, web forms, campaigns and imports history.', 'optional', 16),
  ('automation', 'Workflow Automation', 'أتمتة سير العمل', 'Trigger-condition-action rules.', 'optional', 17),
  ('customization', 'Advanced Customization', 'التخصيص المتقدم', 'Custom fields, tags and business rules.', 'optional', 18);

insert into public.module_dependencies (module_key, depends_on) values
  ('deals', 'contacts'),
  ('pipelines', 'deals'),
  ('quotations', 'products'),
  ('quotations', 'contacts'),
  ('calendar', 'activities'),
  ('marketing', 'leads'),
  ('automation', 'leads');

insert into public.permissions (key, module_key, action, description, supports_scope, sort_order) values
  ('dashboard.read', 'dashboard', 'read', 'View dashboard', false, 1),
  ('team.read', 'team', 'read', 'View users and teams', false, 10),
  ('team.manage', 'team', 'manage', 'Invite, deactivate and reassign users; manage teams', false, 11),
  ('roles.read', 'roles', 'read', 'View roles', false, 20),
  ('roles.manage', 'roles', 'manage', 'Create and edit roles within your own access', false, 21),
  ('settings.manage', 'settings', 'manage', 'Manage organization settings and modules', false, 30),
  ('integrations.manage', 'settings', 'manage', 'Configure integrations and web forms', false, 31),
  ('audit.read', 'settings', 'read', 'View organization audit log', false, 32),
  ('leads.read', 'leads', 'read', 'View leads', true, 40),
  ('leads.create', 'leads', 'create', 'Create leads', true, 41),
  ('leads.update', 'leads', 'update', 'Edit leads', true, 42),
  ('leads.delete', 'leads', 'delete', 'Delete leads', true, 43),
  ('leads.assign', 'leads', 'assign', 'Assign and bulk-reassign leads', true, 44),
  ('leads.import', 'leads', 'import', 'Import leads', false, 45),
  ('leads.export', 'leads', 'export', 'Export leads', false, 46),
  ('leads.convert', 'leads', 'convert', 'Convert leads', true, 47),
  ('contacts.read', 'contacts', 'read', 'View contacts', true, 50),
  ('contacts.create', 'contacts', 'create', 'Create contacts', true, 51),
  ('contacts.update', 'contacts', 'update', 'Edit contacts', true, 52),
  ('contacts.delete', 'contacts', 'delete', 'Delete contacts', true, 53),
  ('contacts.import', 'contacts', 'import', 'Import contacts', false, 54),
  ('contacts.export', 'contacts', 'export', 'Export contacts', false, 55),
  ('companies.read', 'companies', 'read', 'View companies', true, 60),
  ('companies.create', 'companies', 'create', 'Create companies', true, 61),
  ('companies.update', 'companies', 'update', 'Edit companies', true, 62),
  ('companies.delete', 'companies', 'delete', 'Delete companies', true, 63),
  ('companies.import', 'companies', 'import', 'Import companies', false, 64),
  ('companies.export', 'companies', 'export', 'Export companies', false, 65),
  ('deals.read', 'deals', 'read', 'View deals', true, 70),
  ('deals.create', 'deals', 'create', 'Create deals', true, 71),
  ('deals.update', 'deals', 'update', 'Edit and move deals', true, 72),
  ('deals.delete', 'deals', 'delete', 'Delete deals', true, 73),
  ('deals.export', 'deals', 'export', 'Export deals', false, 74),
  ('pipelines.manage', 'pipelines', 'manage', 'Configure pipelines and stages', false, 80),
  ('products.read', 'products', 'read', 'View products and services', true, 90),
  ('products.create', 'products', 'create', 'Create products and services', true, 91),
  ('products.update', 'products', 'update', 'Edit products and services', true, 92),
  ('products.delete', 'products', 'delete', 'Delete products and services', true, 93),
  ('products.import', 'products', 'import', 'Import products', false, 94),
  ('products.export', 'products', 'export', 'Export products', false, 95),
  ('quotations.read', 'quotations', 'read', 'View quotations', true, 100),
  ('quotations.create', 'quotations', 'create', 'Create quotations', true, 101),
  ('quotations.update', 'quotations', 'update', 'Edit drafts, submit, revise', true, 102),
  ('quotations.delete', 'quotations', 'delete', 'Delete draft quotations', true, 103),
  ('quotations.approve', 'quotations', 'approve', 'Approve quotations (never your own)', true, 104),
  ('quotations.send', 'quotations', 'send', 'Send approved quotations', true, 105),
  ('quotations.manage', 'quotations', 'manage', 'Manage quotation templates', false, 106),
  ('activities.read', 'activities', 'read', 'View activities and tasks', true, 110),
  ('activities.create', 'activities', 'create', 'Create activities and tasks', true, 111),
  ('activities.update', 'activities', 'update', 'Edit and complete activities', true, 112),
  ('activities.delete', 'activities', 'delete', 'Delete activities', true, 113),
  ('calendar.read', 'calendar', 'read', 'Use the calendar', false, 120),
  ('communication.read', 'communication', 'read', 'View email log', false, 130),
  ('communication.send', 'communication', 'send', 'Send emails from the CRM', false, 131),
  ('communication.manage', 'communication', 'manage', 'Manage email templates', false, 132),
  ('reports.read', 'reports', 'read', 'View reports (records limited by your scope)', false, 140),
  ('reports.export', 'reports', 'export', 'Export reports', false, 141),
  ('marketing.read', 'marketing', 'read', 'View campaigns and capture logs', false, 150),
  ('marketing.manage', 'marketing', 'manage', 'Manage campaigns', false, 151),
  ('automation.manage', 'automation', 'manage', 'Manage workflow automation', false, 160),
  ('customization.manage', 'customization', 'manage', 'Manage custom fields and tags', false, 170);

-- Platform permissions and the seven internal role presets
insert into public.platform_permissions (key, category, description) values
  ('platform.all', 'system', 'Unrestricted platform access (Super Admin only)'),
  ('dashboard.read', 'dashboard', 'View platform dashboard'),
  ('organizations.read', 'organizations', 'View organizations'),
  ('organizations.manage', 'organizations', 'Create, edit, suspend and offboard organizations'),
  ('organizations.delete', 'organizations', 'Permanently purge offboarded organizations'),
  ('subscriptions.read', 'subscriptions', 'View subscriptions'),
  ('subscriptions.manage', 'subscriptions', 'Change subscription lifecycle'),
  ('packages.manage', 'packages', 'Manage packages and versions'),
  ('modules.read', 'modules', 'View module registry and activations'),
  ('modules.manage', 'modules', 'Manage module registry, entitlements and activations'),
  ('billing.read', 'billing', 'View invoices and payments'),
  ('billing.manage', 'billing', 'Create invoices and record payments'),
  ('platform_users.manage', 'users', 'Invite and manage AJIX staff'),
  ('platform_roles.manage', 'users', 'Manage platform roles'),
  ('support.read', 'support', 'View support tickets'),
  ('support.manage', 'support', 'Respond to and manage tickets'),
  ('support.access_customer_data', 'support', 'Request temporary, customer-approved data access'),
  ('analytics.read', 'analytics', 'View platform analytics'),
  ('integrations.read', 'integrations', 'View webhooks and jobs'),
  ('integrations.manage', 'integrations', 'Retry jobs and manage integrations'),
  ('announcements.manage', 'notifications', 'Manage announcements'),
  ('audit.read', 'audit', 'View audit logs'),
  ('settings.manage', 'settings', 'Manage platform settings and feature flags');

insert into public.platform_roles (key, name, description, is_system) values
  ('super_admin', 'Super Admin', 'Unrestricted platform access.', true),
  ('platform_admin', 'Platform Administrator', 'Operates organizations, packages, modules and settings.', true),
  ('customer_success', 'Customer Success Manager', 'Onboards and supports customer organizations.', true),
  ('subscription_manager', 'Subscription Manager', 'Manages subscriptions and packages.', true),
  ('finance_admin', 'Finance Administrator', 'Manages invoices and payments.', true),
  ('support_engineer', 'Technical Support Engineer', 'Handles tickets and integrations; may request customer-approved access.', true),
  ('auditor', 'Auditor', 'Read-only access to platform records and audit logs.', true);

insert into public.platform_role_permissions (role_id, permission_key)
select r.id, p.key from public.platform_roles r cross join public.platform_permissions p
where (r.key = 'super_admin' and p.key = 'platform.all')
   or (r.key = 'platform_admin' and p.key not in ('platform.all', 'organizations.delete', 'platform_roles.manage'))
   or (r.key = 'customer_success' and p.key in ('dashboard.read', 'organizations.read', 'organizations.manage', 'subscriptions.read',
        'modules.read', 'modules.manage', 'support.read', 'support.manage', 'analytics.read', 'announcements.manage', 'billing.read'))
   or (r.key = 'subscription_manager' and p.key in ('dashboard.read', 'organizations.read', 'subscriptions.read', 'subscriptions.manage',
        'packages.manage', 'modules.read', 'modules.manage', 'billing.read', 'analytics.read'))
   or (r.key = 'finance_admin' and p.key in ('dashboard.read', 'organizations.read', 'subscriptions.read', 'billing.read', 'billing.manage', 'analytics.read'))
   or (r.key = 'support_engineer' and p.key in ('dashboard.read', 'organizations.read', 'subscriptions.read', 'modules.read', 'support.read',
        'support.manage', 'support.access_customer_data', 'integrations.read', 'integrations.manage'))
   or (r.key = 'auditor' and p.key in ('dashboard.read', 'organizations.read', 'subscriptions.read', 'modules.read', 'billing.read',
        'support.read', 'analytics.read', 'integrations.read', 'audit.read'));

insert into public.platform_settings (key, value) values
  ('identity', '{"name":"AJIX CRM","company":"AJIX Technologies","website":"https://ajixtech.com","support_email":"support@ajixtech.com"}'),
  ('localization', '{"default_currency":"AED","default_timezone":"Asia/Dubai","supported_languages":["en","ar"]}'),
  ('security', '{"platform_mfa_required":true,"session_timeout_minutes":720,"password_min_length":10}'),
  ('subscriptions', '{"default_grace_period_days":7,"renewal_reminder_days":7}'),
  ('storage', '{"max_file_size_mb":20,"allowed_mime_types":["application/pdf","image/png","image/jpeg","image/webp","text/csv","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.openxmlformats-officedocument.wordprocessingml.document"]}'),
  ('maintenance', '{"enabled":false,"message":""}'),
  ('legal', '{"terms_url":"","privacy_url":"","dpa_url":""}');

insert into public.feature_flags (key, description, is_enabled) values
  ('automation.email_actions', 'Allow automation workflows to send emails', true),
  ('imports.xlsx', 'Allow Excel (.xlsx) imports', true);

insert into public.notification_templates (key, locale, channel, subject, body) values
  ('invitation', 'en', 'email', 'You are invited to {{organization}} on AJIX CRM', 'Hello {{name}},\n\n{{inviter}} invited you to join {{organization}} on AJIX CRM.\n\nAccept the invitation: {{link}}\n\nThis link expires on {{expires}}.'),
  ('invitation', 'ar', 'email', 'دعوة للانضمام إلى {{organization}} على AJIX CRM', 'مرحباً {{name}}،\n\nدعاك {{inviter}} للانضمام إلى {{organization}} على AJIX CRM.\n\nلقبول الدعوة: {{link}}\n\nتنتهي صلاحية الرابط في {{expires}}.'),
  ('quotation', 'en', 'email', 'Quotation {{number}} from {{organization}}', 'Dear {{name}},\n\nPlease find attached quotation {{number}}.\n\n{{message}}\n\nRegards,\n{{sender}}');

-- Function exposure: anonymous callers may only look up an invitation.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.get_invitation(text) to anon;
revoke execute on function public.hit_rate_limit(text, int, int) from authenticated;
revoke execute on function public.enqueue_job(text, jsonb, uuid, timestamptz, text) from authenticated;
revoke execute on function public.claim_jobs(text, int) from authenticated;
revoke execute on function public.complete_job(uuid, boolean, text) from authenticated;
revoke execute on function public.run_maintenance() from authenticated;
