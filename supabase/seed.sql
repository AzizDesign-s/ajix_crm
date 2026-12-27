-- AJIX CRM — OPTIONAL DEVELOPMENT SEED (fictional data only).
--
-- Run with:  npm run db:seed   (never against production)
-- The seed script first creates the development auth users through the
-- Supabase Admin API, then executes this file with the session flag
-- ajix.allow_dev_seed = on. Without that flag this file refuses to run.

do $$
begin
  if coalesce(current_setting('ajix.allow_dev_seed', true), '') <> 'on' then
    raise exception 'Refusing to run development seed: ajix.allow_dev_seed is not enabled.';
  end if;
  if exists (select 1 from public.organizations where slug = 'falcon-interiors') then
    raise notice 'Development seed already applied; skipping.';
  end if;
end $$;

do $$
declare
  v_admin uuid := (select id from auth.users where email = 'admin@ajix.dev');
  v_falcon_owner uuid := (select id from auth.users where email = 'owner@falcon.dev');
  v_falcon_manager uuid := (select id from auth.users where email = 'manager@falcon.dev');
  v_sara uuid := (select id from auth.users where email = 'sara@falcon.dev');
  v_rahul uuid := (select id from auth.users where email = 'rahul@falcon.dev');
  v_oasis_owner uuid := (select id from auth.users where email = 'owner@oasis.dev');
  v_omar uuid := (select id from auth.users where email = 'omar@oasis.dev');
  v_nimbus_owner uuid := (select id from auth.users where email = 'owner@nimbus.dev');
  v_pkg uuid;
  v_starter uuid; v_pro uuid; v_ent uuid;
  v_result jsonb;
  v_falcon uuid; v_oasis uuid; v_nimbus uuid;
  v_role_admin uuid; v_role_manager uuid; v_role_user uuid;
  v_team_a uuid; v_team_b uuid;
  v_pipeline uuid;
  v_first text[] := array['Ahmed','Fatima','Rahul','Sara','Omar','Priya','Khalid','Layla','John','Maria','Yusuf','Aisha','Hassan','Noor','Vikram','Elena','Tariq','Mei','Ali','Hana'];
  v_last text[] := array['Al Mansoori','Khan','Menon','Haddad','Siddiqui','Nair','Rahman','Aziz','Carter','Lopez','Qureshi','Patel','Darwish','Fayed','Iyer','Petrova','Hamdan','Chen','Raza','Saleh'];
  v_companies text[] := array['Desert Bloom Hospitality','Marina Heights Developers','Al Noor Trading','BlueWave Logistics','Palm Grove Clinics','Skyline Ventures','Golden Sands Retail','Crescent Events','Harbor Tech FZ-LLC','Emerald Education Group'];
  v_industries text[] := array['Hospitality','Real Estate','Trading','Logistics','Healthcare','Investment','Retail','Events','Technology','Education'];
  v_company_ids uuid[] := '{}';
  v_contact_ids uuid[] := '{}';
  v_product_ids uuid[] := '{}';
  v_status_ids uuid[];
  v_source_ids uuid[];
  v_stage_ids uuid[];
  v_lost_stage uuid; v_won_stage uuid;
  v_owners uuid[];
  v_id uuid;
  v_q uuid;
  v_lead uuid;
  i int;
begin
  if exists (select 1 from public.organizations where slug = 'falcon-interiors') then
    return;
  end if;
  if v_admin is null or v_falcon_owner is null or v_sara is null then
    raise exception 'Development auth users are missing. Run scripts/seed-dev.mjs instead of executing seed.sql directly.';
  end if;

  -- Super Admin (development only: MFA not enforced)
  insert into public.platform_users (user_id, role_id, status, mfa_required)
  values (v_admin, (select id from public.platform_roles where key = 'super_admin'), 'active', false)
  on conflict (user_id) do nothing;
  update public.profiles set full_name = 'AJIX Platform Admin' where id = v_admin;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- Packages (sample prices for development only — configure real pricing in the portal)
  insert into public.packages (key, name, tier, description, created_by) values
    ('starter', 'Starter', 'starter', 'Core CRM for small teams.', v_admin) returning id into v_starter;
  insert into public.package_versions (package_id, version, monthly_price, annual_price, user_limit, storage_limit_mb, trial_days, is_published, published_at, notes)
  values (v_starter, 1, 199, 1990, 5, 2048, 14, false, null, 'DEV SAMPLE PRICING') returning id into v_pkg;
  insert into public.package_version_modules (package_version_id, module_key, inclusion)
  select v_pkg, key, case when key in ('products', 'quotations', 'marketing') then 'optional' else 'included' end
  from public.modules where category = 'base' or key = 'marketing';
  update public.package_versions set is_published = true, published_at = now() where id = v_pkg;
  update public.packages set current_version_id = v_pkg where id = v_starter;

  insert into public.packages (key, name, tier, description, created_by) values
    ('professional', 'Professional', 'professional', 'Full sales suite with quotations and lead capture.', v_admin) returning id into v_pro;
  insert into public.package_versions (package_id, version, monthly_price, annual_price, user_limit, storage_limit_mb, trial_days, notes)
  values (v_pro, 1, 499, 4990, 20, 10240, 14, 'DEV SAMPLE PRICING') returning id into v_pkg;
  insert into public.package_version_modules (package_version_id, module_key, inclusion)
  select v_pkg, key, case when key in ('automation', 'customization') then 'optional' else 'included' end
  from public.modules where category <> 'system';
  update public.package_versions set is_published = true, published_at = now() where id = v_pkg;
  update public.packages set current_version_id = v_pkg where id = v_pro;
  v_pro := v_pkg;

  insert into public.packages (key, name, tier, description, created_by) values
    ('enterprise', 'Enterprise', 'enterprise', 'Everything, including automation and advanced customization.', v_admin) returning id into v_ent;
  insert into public.package_versions (package_id, version, monthly_price, annual_price, user_limit, storage_limit_mb, trial_days, notes)
  values (v_ent, 1, 1299, 12990, 100, 51200, 30, 'DEV SAMPLE PRICING') returning id into v_pkg;
  insert into public.package_version_modules (package_version_id, module_key, inclusion)
  select v_pkg, key, 'included' from public.modules where category <> 'system';
  update public.package_versions set is_published = true, published_at = now() where id = v_pkg;
  update public.packages set current_version_id = v_pkg where id = v_ent;
  v_ent := v_pkg;

  insert into public.packages (key, name, tier, description, is_available, created_by) values
    ('custom', 'Custom', 'custom', 'Negotiated enterprise agreements.', true, v_admin);

  -- Organizations
  v_result := public.provision_organization(jsonb_build_object(
    'name', 'Falcon Interiors LLC', 'slug', 'falcon-interiors', 'industry', 'Interior Design', 'contact_name', 'Layla Aziz',
    'contact_phone', '+971 4 555 0101', 'city', 'Dubai', 'package_version_id', v_ent,
    'subscription', jsonb_build_object('mode', 'active', 'billing_cycle', 'annual', 'period_months', 12),
    'owner', jsonb_build_object('email', 'owner@falcon.dev', 'full_name', 'Layla Aziz')));
  v_falcon := (v_result ->> 'organization_id')::uuid;

  v_result := public.provision_organization(jsonb_build_object(
    'name', 'Oasis Realty Brokers', 'slug', 'oasis-realty', 'industry', 'Real Estate', 'contact_name', 'Khalid Rahman',
    'city', 'Abu Dhabi', 'package_version_id', v_pro,
    'subscription', jsonb_build_object('mode', 'active', 'billing_cycle', 'monthly'),
    'owner', jsonb_build_object('email', 'owner@oasis.dev', 'full_name', 'Khalid Rahman')));
  v_oasis := (v_result ->> 'organization_id')::uuid;

  v_result := public.provision_organization(jsonb_build_object(
    'name', 'Nimbus IT Solutions', 'slug', 'nimbus-it', 'industry', 'IT Services', 'contact_name', 'Mei Chen',
    'city', 'Sharjah', 'package_version_id', (select current_version_id from public.packages where key = 'starter'),
    'subscription', jsonb_build_object('mode', 'trial'),
    'owner', jsonb_build_object('email', 'owner@nimbus.dev', 'full_name', 'Mei Chen')));
  v_nimbus := (v_result ->> 'organization_id')::uuid;

  -- Memberships (development shortcut instead of accepting invitations)
  update public.invitations set status = 'accepted', accepted_at = now() where organization_id in (v_falcon, v_oasis, v_nimbus);

  select id into v_role_admin from public.organization_roles where organization_id = v_falcon and key = 'org_admin';
  select id into v_role_manager from public.organization_roles where organization_id = v_falcon and key = 'manager';
  select id into v_role_user from public.organization_roles where organization_id = v_falcon and key = 'standard_user';
  insert into public.teams (organization_id, name, description, leader_id) values (v_falcon, 'Residential Projects', 'Villas and apartments', v_falcon_manager) returning id into v_team_a;
  insert into public.teams (organization_id, name, description) values (v_falcon, 'Commercial Projects', 'Offices, retail and hospitality') returning id into v_team_b;
  insert into public.departments (organization_id, name) values (v_falcon, 'Sales'), (v_falcon, 'Design Studio');

  insert into public.organization_memberships (organization_id, user_id, role_id, team_id, status, joined_at, job_title) values
    (v_falcon, v_falcon_owner, v_role_admin, null, 'active', now() - interval '300 days', 'Managing Director'),
    (v_falcon, v_falcon_manager, v_role_manager, v_team_a, 'active', now() - interval '280 days', 'Sales Manager'),
    (v_falcon, v_sara, v_role_user, v_team_a, 'active', now() - interval '200 days', 'Sales Executive'),
    (v_falcon, v_rahul, v_role_user, v_team_b, 'active', now() - interval '150 days', 'Sales Executive');
  update public.organizations set owner_user_id = v_falcon_owner where id = v_falcon;
  update public.profiles set full_name = 'Layla Aziz' where id = v_falcon_owner;
  update public.profiles set full_name = 'Tariq Hamdan' where id = v_falcon_manager;
  update public.profiles set full_name = 'Sara Haddad' where id = v_sara;
  update public.profiles set full_name = 'Rahul Menon' where id = v_rahul;

  insert into public.organization_memberships (organization_id, user_id, role_id, status, joined_at, job_title) values
    (v_oasis, v_oasis_owner, (select id from public.organization_roles where organization_id = v_oasis and key = 'org_admin'), 'active', now() - interval '120 days', 'Founder'),
    (v_oasis, v_omar, (select id from public.organization_roles where organization_id = v_oasis and key = 'standard_user'), 'active', now() - interval '90 days', 'Property Consultant');
  update public.organizations set owner_user_id = v_oasis_owner where id = v_oasis;
  update public.profiles set full_name = 'Khalid Rahman' where id = v_oasis_owner;
  update public.profiles set full_name = 'Omar Siddiqui' where id = v_omar;

  insert into public.organization_memberships (organization_id, user_id, role_id, status, joined_at, job_title) values
    (v_nimbus, v_nimbus_owner, (select id from public.organization_roles where organization_id = v_nimbus and key = 'org_admin'), 'active', now() - interval '5 days', 'CEO');
  update public.organizations set owner_user_id = v_nimbus_owner where id = v_nimbus;
  update public.profiles set full_name = 'Mei Chen' where id = v_nimbus_owner;

  -- ===================== Falcon Interiors CRM data =========================
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_falcon_owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  v_owners := array[v_sara, v_rahul, v_falcon_manager, v_sara, v_rahul];

  select array_agg(id order by sort_order) into v_status_ids from public.lead_statuses where organization_id = v_falcon and category <> 'converted';
  select array_agg(id order by sort_order) into v_source_ids from public.lead_sources where organization_id = v_falcon;
  select id into v_pipeline from public.pipelines where organization_id = v_falcon and is_default;
  select array_agg(id order by sort_order) into v_stage_ids from public.pipeline_stages where pipeline_id = v_pipeline and kind = 'open';
  select id into v_won_stage from public.pipeline_stages where pipeline_id = v_pipeline and kind = 'won';
  select id into v_lost_stage from public.pipeline_stages where pipeline_id = v_pipeline and kind = 'lost';

  insert into public.product_categories (organization_id, name) values (v_falcon, 'Design Services'), (v_falcon, 'Furniture'), (v_falcon, 'Fit-out');
  insert into public.products (organization_id, item_type, name, sku, description, category_id, unit_price, tax_rate, unit, max_discount_percent) values
    (v_falcon, 'service', 'Interior Design Consultation', 'SRV-CONSULT', '2-hour on-site consultation with a senior designer', (select id from public.product_categories where organization_id = v_falcon and name = 'Design Services'), 750, 5, 'session', 10),
    (v_falcon, 'service', 'Full Villa Design Package', 'SRV-VILLA', 'Concept, 3D visualisation and technical drawings', (select id from public.product_categories where organization_id = v_falcon and name = 'Design Services'), 45000, 5, 'project', 15),
    (v_falcon, 'service', 'Office Fit-out Management', 'SRV-FITOUT', 'Project management per square metre', (select id from public.product_categories where organization_id = v_falcon and name = 'Fit-out'), 120, 5, 'sqm', 10),
    (v_falcon, 'product', 'Custom Walnut Dining Table', 'FUR-DT-01', 'Solid walnut, seats 8', (select id from public.product_categories where organization_id = v_falcon and name = 'Furniture'), 8900, 5, 'unit', 5),
    (v_falcon, 'product', 'Linen Lounge Sofa', 'FUR-SF-02', '3-seater, performance linen', (select id from public.product_categories where organization_id = v_falcon and name = 'Furniture'), 6400, 5, 'unit', 5),
    (v_falcon, 'product', 'Designer Pendant Light', 'FUR-LT-03', 'Hand-blown glass pendant', (select id from public.product_categories where organization_id = v_falcon and name = 'Furniture'), 1250, 5, 'unit', 10);
  -- [1] FUR-DT-01 [2] FUR-LT-03 [3] FUR-SF-02 [4] SRV-CONSULT [5] SRV-FITOUT [6] SRV-VILLA
  select array_agg(id order by sku) into v_product_ids from public.products where organization_id = v_falcon;

  -- Alternate the two fictional account owners used in the quote fixtures so the original authors
  -- have own-scope access to the exact selected company and contact. Keep total owner counts unchanged.
  for i in 1 .. array_length(v_companies, 1) loop
    insert into public.companies (organization_id, name, industry, website, phone, size_range, segment, owner_id, created_at)
    values (v_falcon, v_companies[i], v_industries[i], 'https://' || lower(replace(split_part(v_companies[i], ' ', 1), '-', '')) || '.example',
            '+971 4 ' || (300 + i) || ' ' || (1000 + i * 7), (array['11-50','51-200','201-500'])[1 + i % 3],
            (array['SMB','Mid-market','Enterprise'])[1 + i % 3], case i when 8 then v_rahul when 9 then v_sara else v_owners[1 + i % 5] end, now() - make_interval(days => 200 - i * 10))
    returning id into v_id;
    v_company_ids := v_company_ids || v_id;
  end loop;

  for i in 1 .. 20 loop
    insert into public.contacts (organization_id, first_name, last_name, email, phone, job_title, company_id, owner_id, preferred_channel, created_at)
    values (v_falcon, v_first[i], v_last[i], lower(v_first[i]) || '.' || lower(replace(v_last[i], ' ', '')) || '@contact.example',
            '+97150' || lpad((1000000 + i * 37)::text, 7, '0'), (array['Owner','Procurement Manager','Facilities Director','CEO','Operations Head'])[1 + i % 5],
            v_company_ids[1 + (i - 1) % 10], case i when 8 then v_rahul when 9 then v_sara else v_owners[1 + i % 5] end, (array['email','phone','whatsapp'])[1 + i % 3],
            now() - make_interval(days => 180 - i * 6))
    returning id into v_id;
    v_contact_ids := v_contact_ids || v_id;
  end loop;

  for i in 1 .. 45 loop
    insert into public.leads (organization_id, first_name, last_name, email, phone, company_name, job_title, status_id, source_id, priority, score,
                              estimated_value, owner_id, created_at, next_follow_up_at, utm)
    values (v_falcon, v_first[1 + (i * 7) % 20], v_last[1 + (i * 3) % 20],
            'lead' || i || '@prospect.example', '+97155' || lpad((2000000 + i * 113)::text, 7, '0'),
            case when i % 3 = 0 then null else v_companies[1 + i % 10] || ' Group' end,
            (array['Homeowner','Project Manager','Architect','Procurement Lead'])[1 + i % 4],
            v_status_ids[1 + i % array_length(v_status_ids, 1)], v_source_ids[1 + (i * 5) % array_length(v_source_ids, 1)],
            (array['low','medium','high','urgent'])[1 + i % 4], (i * 17) % 100,
            (array[15000, 35000, 60000, 120000, 250000])[1 + i % 5], v_owners[1 + i % 5],
            now() - make_interval(days => (i * 4) % 170, hours => i),
            case when i % 4 = 0 then now() + make_interval(days => i % 9) end,
            case when i % 5 = 0 then '{"utm_source":"instagram","utm_campaign":"villa-refresh"}'::jsonb else '{}'::jsonb end);
  end loop;
  -- Two intentional duplicates for the duplicate review workflow
  insert into public.leads (organization_id, first_name, last_name, email, phone, status_id, source_id, owner_id)
  values (v_falcon, 'Fatima', 'Khan', 'lead3@prospect.example', '055 2000339', v_status_ids[1], v_source_ids[2], v_sara),
         (v_falcon, 'Noor', 'Fayed', 'noor.fayed@contact.example', null, v_status_ids[1], v_source_ids[1], v_rahul);

  for i in 1 .. 18 loop
    insert into public.deals (organization_id, name, pipeline_id, stage_id, value, expected_close_date, contact_id, company_id, owner_id, created_at,
                              probability, lost_reason)
    values (v_falcon,
            v_companies[1 + i % 10] || ' — ' || (array['Lobby redesign','Villa fit-out','Office refurbishment','Furniture package','Show apartment'])[1 + i % 5],
            v_pipeline,
            case when i <= 12 then v_stage_ids[1 + i % array_length(v_stage_ids, 1)] when i <= 16 then v_won_stage else v_lost_stage end,
            (array[28000, 54000, 96000, 180000, 320000, 75000])[1 + i % 6],
            current_date + (i * 9 - 40), v_contact_ids[i], v_company_ids[1 + i % 10], v_owners[1 + i % 5],
            now() - make_interval(days => 20 + i * 8), null,
            case when i > 16 then (array['Price too high','Chose competitor'])[i - 16] end)
    returning id into v_id;
    if i > 12 then
      perform private.allow_workflow('deal_stage');
      update public.deals set won_at = case when status = 'won' then now() - make_interval(days => (i - 12) * 25) end,
                              lost_at = case when status = 'lost' then now() - make_interval(days => (i - 12) * 9) end
      where id = v_id;
    end if;
  end loop;

  for i in 1 .. 24 loop
    insert into public.activities (organization_id, type, subject, priority, status, due_at, start_at, end_at, owner_id, contact_id, deal_id, completed_at)
    values (v_falcon, (array['task','call','meeting','follow_up'])[1 + i % 4],
            (array['Send mood board','Call to confirm budget','Site visit','Follow up on proposal','Material selection meeting','Check delivery schedule'])[1 + i % 6],
            (array['low','medium','high'])[1 + i % 3],
            case when i % 5 = 0 then 'completed' else 'open' end,
            now() + make_interval(days => i % 10 - 3, hours => i),
            case when i % 4 = 2 then now() + make_interval(days => i % 10 - 3, hours => 10) end,
            case when i % 4 = 2 then now() + make_interval(days => i % 10 - 3, hours => 11) end,
            v_owners[1 + i % 5], v_contact_ids[1 + i % 20],
            (select id from public.deals where organization_id = v_falcon order by created_at limit 1 offset (i % 12)),
            case when i % 5 = 0 then now() - interval '1 day' end);
  end loop;

  insert into public.notes (organization_id, body, lead_id, owner_id)
  select v_falcon, 'Client prefers warm neutral palette; budget flexible for lighting.', id, owner_id
  from public.leads where organization_id = v_falcon order by created_at desc limit 5;

  -- Quotations: one approved & sent, one pending approval, one draft
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_sara, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  v_q := public.create_quotation(v_falcon, jsonb_build_object(
    'title', 'Villa 14 — Living & Dining', 'contact_id', v_contact_ids[3], 'company_id', v_company_ids[3],
    'deal_id', (select id from public.deals where organization_id = v_falcon and owner_id = v_sara and status = 'open' limit 1),
    'items', jsonb_build_array(
      jsonb_build_object('product_id', v_product_ids[1], 'quantity', 1),
      jsonb_build_object('product_id', v_product_ids[3], 'quantity', 2, 'discount_percent', 5),
      jsonb_build_object('product_id', v_product_ids[2], 'quantity', 4),
      jsonb_build_object('name', 'Delivery & installation', 'quantity', 1, 'unit_price', 1500, 'tax_rate', 5, 'item_type', 'custom'))));
  perform public.submit_quotation(v_q);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_falcon_manager, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.decide_quotation(v_q, 'approved', null);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_sara, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.mark_quotation_sent(v_q, 'manual');

  v_q := public.create_quotation(v_falcon, jsonb_build_object(
    'title', 'Harbor Tech HQ — Fit-out management', 'contact_id', v_contact_ids[9], 'company_id', v_company_ids[9],
    'items', jsonb_build_array(jsonb_build_object('product_id', v_product_ids[5], 'quantity', 850),
                               jsonb_build_object('product_id', v_product_ids[4], 'quantity', 2))));
  perform public.submit_quotation(v_q);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_rahul, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.create_quotation(v_falcon, jsonb_build_object(
    'title', 'Crescent Events — Show apartment styling', 'contact_id', v_contact_ids[8],
    'items', jsonb_build_array(jsonb_build_object('product_id', v_product_ids[6], 'quantity', 1, 'discount_percent', 10))));

  -- Convert two qualified leads
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_falcon_owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  for v_lead in select l.id from public.leads l join public.lead_statuses s on s.id = l.status_id
                where l.organization_id = v_falcon and s.category = 'qualified' and l.owner_id in (v_rahul, v_sara) order by l.created_at limit 2 loop
    perform public.convert_lead(v_lead, jsonb_build_object('contact_mode', 'new', 'company_mode', 'new', 'create_deal', true));
  end loop;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_falcon_owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  insert into public.email_templates (organization_id, name, category, subject, body) values
    (v_falcon, 'Initial follow-up', 'follow_up', 'Great speaking with you, {{first_name}}', 'Hi {{first_name}},\n\nThank you for your interest in Falcon Interiors. I would love to arrange a short consultation.\n\nBest regards,\n{{sender_name}}');
  insert into public.tags (organization_id, name, color) values (v_falcon, 'VIP', 'amber'), (v_falcon, 'Referral partner', 'green'), (v_falcon, 'Hot', 'red');
  insert into public.campaigns (organization_id, name, channel, status, budget, starts_on, utm_campaign) values
    (v_falcon, 'Villa Refresh — Instagram', 'meta', 'active', 12000, current_date - 60, 'villa-refresh');
  insert into public.web_forms (organization_id, name, allowed_origins, default_owner_id) values
    (v_falcon, 'Website contact form', array['http://localhost:3000'], v_sara);
  insert into public.automation_workflows (organization_id, name, trigger_event, conditions, actions, is_active) values
    (v_falcon, 'Follow up new Meta leads', 'lead.created', '[{"field":"source_key","operator":"eq","value":"meta_ads"}]',
     '[{"type":"create_task","subject":"Call new Meta lead within 1 hour","due_in_hours":1,"priority":"high"},{"type":"notify","title":"New Meta lead assigned to you"}]', true);

  -- ===================== Oasis Realty CRM data ============================
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_oasis_owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  for i in 1 .. 15 loop
    insert into public.leads (organization_id, first_name, last_name, email, phone, priority, owner_id, created_at, estimated_value, source_id)
    values (v_oasis, v_first[1 + (i * 3) % 20], v_last[1 + (i * 11) % 20], 'buyer' || i || '@oasis-prospect.example',
            '+97156' || lpad((3000000 + i * 91)::text, 7, '0'), (array['medium','high'])[1 + i % 2],
            case when i % 2 = 0 then v_omar else v_oasis_owner end, now() - make_interval(days => i * 3),
            (array[1200000, 2500000, 850000])[1 + i % 3],
            (select id from public.lead_sources where organization_id = v_oasis and key = (array['website','meta_ads','referral','walk_in'])[1 + i % 4]));
  end loop;

  -- ===================== Platform billing and support =====================
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_id := public.save_invoice(jsonb_build_object('organization_id', v_falcon, 'currency', 'AED', 'issue', true,
    'issue_date', current_date - 40, 'due_date', current_date - 26,
    'items', jsonb_build_array(jsonb_build_object('description', 'AJIX CRM Enterprise — annual subscription', 'quantity', 1, 'unit_price', 12990, 'tax_rate', 5))));
  perform public.record_invoice_payment(v_id, 13639.50, 'bank_transfer', 'TRX-88213', current_date - 30, null);

  v_id := public.save_invoice(jsonb_build_object('organization_id', v_oasis, 'currency', 'AED', 'issue', true,
    'issue_date', current_date - 10, 'due_date', current_date + 4,
    'items', jsonb_build_array(jsonb_build_object('description', 'AJIX CRM Professional — monthly subscription', 'quantity', 1, 'unit_price', 499, 'tax_rate', 5))));
  perform public.record_invoice_payment(v_id, 200, 'card', 'POS-1192', current_date - 5, 'Partial payment');

  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_falcon_owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.create_support_ticket(v_falcon, 'Need help configuring Meta Lead Ads', 'technical', 'high',
    'We connected our Facebook page but leads are not appearing yet.');

  insert into public.platform_announcements (title, body, kind, audience, is_published, created_by)
  values ('Welcome to AJIX CRM', 'Your workspace is ready. Explore leads, deals and quotations from the sidebar.', 'general', 'global', true, v_admin);

  perform set_config('request.jwt.claims', '', true);
end $$;
