// Fills a LOCAL test copy with realistic fictional data so every role can be tried by hand.
// It refuses any host that is not this computer; there is no override.
// Passwords come from DEV_SEED_PASSWORD in the local .env file and are never printed.
//   node scripts/seed-testing.mjs
import pg from "pg";
import { loadEnv, requireEnv, isProduction } from "./lib/env.mjs";
import { adminClient, findUserByEmail } from "./lib/supabase-admin.mjs";

loadEnv();
requireEnv("DATABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "DEV_SEED_PASSWORD");
const loopback = (url) => ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
if (isProduction() || !loopback(process.env.DATABASE_URL) || !loopback(process.env.NEXT_PUBLIC_SUPABASE_URL)) {
  console.error("Refusing: test data is only for a database on this computer.");
  process.exit(1);
}

const pick = (list, i) => list[((i % list.length) + list.length) % list.length];
const FIRST =
  "Ahmed Fatima Rohan Sana Omar Priya Khalid Layan John Maria Yusuf Aisha Hassan Noor Vikram Elena Tariq Mei Ali Hana Sami Reem Daniel Joseph Maya".split(
    " ",
  );
const LAST =
  "Al Suwaidi|Khan|Mehta|Haddad|Siddiqui|Nair|Rahman|Aziz|Carter|Lopez|Qureshi|Patel|Darwish|Fayed|Iyer|Petrova|Hamdan|Chen|Raza|Saleh|Mansour|D'Souza|Farouk".split(
    "|",
  );
const FIRMS = [
  ["Blue Horizon Hotels", "Hospitality"],
  ["Marina Crest Properties", "Real Estate"],
  ["Oryx Contracting", "Construction"],
  ["Falak Logistics", "Logistics"],
  ["Palm Care Clinics", "Healthcare"],
  ["Summit Holdings", "Investment"],
  ["Golden Dunes Retail", "Retail"],
  ["Crescent Moon Events", "Events"],
  ["Harbour Digital FZ-LLC", "Technology"],
  ["Emerald Learning Academy", "Education"],
  ["Zenith Engineering", "Construction"],
  ["Coral Bay Restaurants", "Hospitality"],
  ["Nakheel Garden Centre", "Retail"],
  ["Atlas Freight Services", "Logistics"],
  ["Sapphire Legal Consultants", "Legal"],
  ["Al Waha Pharmacy Group", "Healthcare"],
  ["Pioneer Steel Works", "Manufacturing"],
  ["Velvet Interiors Studio", "Design"],
  ["Northwind Foods Trading", "Trading"],
  ["Lighthouse Nursery", "Education"],
  ["Quartz Fitness Clubs", "Wellness"],
  ["Meridian Travel House", "Travel"],
  ["Ibex Security Systems", "Technology"],
  ["Rimal Real Estate", "Real Estate"],
];
const PEOPLE = {
  you: ["superadmin@ajix.test", "Aji Super Admin"],
  qa: ["qa.super@ajix.test", "QA Super Admin"],
  owner: ["owner@desertpearl.test", "Huda Al Suwaidi"],
  admin: ["admin@desertpearl.test", "Nadia Rahman"],
  manager: ["manager@desertpearl.test", "Karim Haddad"],
  manager2: ["manager2@desertpearl.test", "Leila Fayed"],
  emp1: ["employee@desertpearl.test", "Sameer Khan"],
  emp2: ["employee2@desertpearl.test", "Anita Nair"],
  emp3: ["employee3@desertpearl.test", "Yousef Darwish"],
  emp4: ["employee4@desertpearl.test", "Grace Lopez"],
};
// name, slug, industry, city, contact, package, mode, months since joining, state
const CUSTOMERS = [
  [
    "Bright Smile Dental Clinic",
    "bright-smile",
    "Healthcare",
    "Dubai",
    "Dr. Rana Saleh",
    "starter",
    "trial",
    0,
    "trial",
  ],
  ["Gulf Star Logistics", "gulf-star", "Logistics", "Sharjah", "Imran Qureshi", "professional", "active", 7, "overdue"],
  [
    "Green Oasis Landscaping",
    "green-oasis",
    "Landscaping",
    "Al Ain",
    "Mona Farouk",
    "starter",
    "active",
    5,
    "suspended",
  ],
  ["Skyline Auto Rental", "skyline-auto", "Automotive", "Dubai", "Peter Carter", "professional", "active", 9, "paid"],
  [
    "Pearl Coast Events",
    "pearl-coast",
    "Events",
    "Ras Al Khaimah",
    "Sofia Petrova",
    "starter",
    "active",
    8,
    "cancelled",
  ],
  [
    "Metro Medical Supplies",
    "metro-medical",
    "Healthcare",
    "Abu Dhabi",
    "Faisal Mansour",
    "enterprise",
    "active",
    11,
    "paid",
  ],
  ["Sunrise Travel Agency", "sunrise-travel", "Travel", "Ajman", "Deepa Iyer", "starter", "trial", 2, "expired"],
  ["Noura Fashion House", "noura-fashion", "Retail", "Dubai", "Noura Hamdan", "professional", "active", 3, "part-paid"],
];
const ids = {};
const admin = adminClient();
async function account(email, name) {
  const found = await findUserByEmail(admin, email);
  if (found) return found.id;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: process.env.DEV_SEED_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error) throw error;
  return data.user.id;
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const q = async (sql, args) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await q(sql, args))[0];
const add = async (table, row) => {
  const keys = Object.keys(row);
  const { id } = await one(
    `insert into public.${table} (${keys.join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")}) returning *`,
    keys.map((k) =>
      row[k] && typeof row[k] === "object" && !(row[k] instanceof Date) && !Array.isArray(row[k])
        ? JSON.stringify(row[k])
        : row[k],
    ),
  );
  return id;
};
const as = (id, aal = "aal1") =>
  q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: "authenticated", aal })]);
const days = (n, hour = 9) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const day = (n) => days(n).toISOString().slice(0, 10);
const call = async (sql, args) => Object.values(await one(sql, args))[0];

async function organization(superId, [name, slug, industry, city, contact, pack, mode], owner, ownerId, annual) {
  await as(superId, "aal2");
  const version = (await one("select current_version_id v from public.packages where key=$1", [pack])).v;
  const made = await call("select public.provision_organization($1)", [
    JSON.stringify({
      name,
      slug,
      industry,
      contact_name: contact,
      city,
      contact_phone: "+971 4 555 0" + (100 + slug.length * 7),
      website: `https://${slug}.example`,
      package_version_id: version,
      subscription: { mode, billing_cycle: annual ? "annual" : "monthly" },
      owner: { email: owner, full_name: contact },
    }),
  ]);
  const org = made.organization_id;
  await q("update public.invitations set status='accepted', accepted_at=now() where organization_id=$1", [org]);
  const roles = Object.fromEntries(
    (await q("select key,id from public.organization_roles where organization_id=$1", [org])).map((r) => [r.key, r.id]),
  );
  await add("organization_memberships", {
    organization_id: org,
    user_id: ownerId,
    role_id: roles.org_admin,
    status: "active",
    joined_at: days(-300),
    job_title: "Managing Director",
  });
  await q("update public.organizations set owner_user_id=$2 where id=$1", [org, ownerId]);
  await q("update public.profiles set full_name=$2 where id=$1", [ownerId, contact]);
  return { org, roles, sub: made.subscription_id, version };
}
async function lookups(org) {
  const pipeline = (await one("select id from public.pipelines where organization_id=$1 and is_default", [org])).id;
  const stages = await q("select id,kind from public.pipeline_stages where pipeline_id=$1 order by sort_order", [
    pipeline,
  ]);
  return {
    pipeline,
    open: stages.filter((s) => s.kind === "open").map((s) => s.id),
    won: stages.find((s) => s.kind === "won").id,
    lost: stages.find((s) => s.kind === "lost").id,
    statuses: await q(
      "select id,key,category from public.lead_statuses where organization_id=$1 and category<>'converted' order by sort_order",
      [org],
    ),
    sources: await q("select id,key from public.lead_sources where organization_id=$1 order by sort_order", [org]),
  };
}
async function sales(org, owners, size, look, extra = {}) {
  const firms = [],
    people = [],
    deals = [],
    leads = [];
  for (let i = 0; i < size.firms; i++) {
    const [name, industry] = FIRMS[i];
    firms.push(
      await add("companies", {
        organization_id: org,
        name,
        industry,
        website: `https://${name.split(" ")[0].toLowerCase()}.example`,
        email: `info@${name.split(" ")[0].toLowerCase()}.example`,
        phone: `+971 4 3${String(10 + i)} ${1000 + i * 37}`,
        size_range: pick(["11-50", "51-200", "201-500", "1-10"], i),
        segment: pick(["SMB", "Mid-market", "Enterprise"], i),
        annual_revenue: 500000 * (1 + (i % 9)),
        owner_id: pick(owners, i),
        created_at: days(-330 + i * 12),
      }),
    );
  }
  for (let i = 0; i < size.people; i++) {
    const first = pick(FIRST, i * 3 + 1),
      last = pick(LAST, i * 5 + 2);
    people.push(
      await add("contacts", {
        organization_id: org,
        first_name: first,
        last_name: last,
        email: `${first}.${last}${i}@contact.example`.toLowerCase().replace(/[' ]/g, ""),
        phone: `+97150${String(1000000 + i * 4391)}`,
        whatsapp: i % 2 ? `+97150${String(1000000 + i * 4391)}` : null,
        job_title: pick(
          ["Owner", "Procurement Manager", "Facilities Director", "CEO", "Operations Head", "Finance Manager"],
          i,
        ),
        company_id: firms[i % firms.length],
        preferred_channel: pick(["email", "phone", "whatsapp"], i),
        owner_id: pick(owners, i),
        created_at: days(-320 + ((i * 7) % 310)),
      }),
    );
  }
  for (let i = 0; i < size.leads; i++) {
    const age = Math.round(Math.pow((i % 60) / 60, 1.4) * 340),
      status = pick(look.statuses, i * 3 + 1),
      first = pick(FIRST, i * 7),
      last = pick(LAST, i * 3);
    leads.push(
      await add("leads", {
        organization_id: org,
        first_name: first,
        last_name: last,
        email: `${first}.${last}${i}@prospect.example`.toLowerCase().replace(/[' ]/g, ""),
        phone: `+97155${String(2000000 + i * 3571)}`,
        company_name: i % 3 ? pick(FIRMS, i * 5)[0] + " Group" : null,
        job_title: pick(["Homeowner", "Project Manager", "Architect", "Procurement Lead", "Office Manager"], i),
        status_id: status.id,
        disqualified_reason: /disq|unqual|lost/.test(status.category + status.key) ? "Budget too small" : null,
        source_id: pick(look.sources, i * 5).id,
        campaign_id: extra.campaigns && i % 4 === 0 ? pick(extra.campaigns, i) : null,
        priority: pick(["low", "medium", "high", "urgent"], i * 3),
        score: (i * 17) % 100,
        estimated_value: pick([8000, 15000, 35000, 60000, 120000, 250000], i),
        city: pick(["Dubai", "Abu Dhabi", "Sharjah", "Ajman"], i),
        description: pick(
          [
            "Asked for a quotation by email.",
            "Met at the trade fair, wants a site visit.",
            "Comparing us with two other suppliers.",
            "Needs delivery before the end of the quarter.",
          ],
          i,
        ),
        next_follow_up_at: i % 3 === 0 ? days((i % 15) - 5, 11) : null,
        last_contacted_at: i % 2 ? days(-(i % 20)) : null,
        owner_id: i % 17 === 0 && size.unassigned ? null : pick(owners, i),
        created_at: days(-age - 1, 8 + (i % 9)),
      }),
    );
  }
  for (let i = 0; i < size.deals; i++) {
    const kind = i % 10 < 5 ? "open" : i % 10 < 8 ? "won" : "lost",
      age = 15 + ((i * 13) % 300),
      value = pick([12000, 28000, 54000, 96000, 180000, 42000, 75000], i);
    const id = await add("deals", {
      organization_id: org,
      name: `${FIRMS[i % size.firms][0]} – ${pick(["Office furniture", "Warehouse racking", "Lobby refresh", "Annual supply contract", "Meeting room package", "Reception desk"], i)}`,
      pipeline_id: look.pipeline,
      stage_id: kind === "open" ? pick(look.open, i * 3) : look[kind],
      value,
      expected_close_date: kind === "open" ? day(((i * 11) % 90) - 20) : day(-Math.max(1, age - 20)),
      contact_id: people[i % people.length],
      company_id: firms[i % firms.length],
      owner_id: pick(owners, i),
      created_at: days(-age),
      lost_reason: kind === "lost" ? pick(["Price too high", "Chose competitor", "No budget"], i) : null,
    });
    if (kind !== "open") {
      await q("select private.allow_workflow('deal_stage')");
      await q(`update public.deals set ${kind}_at=$2 where id=$1`, [id, days(-Math.max(1, Math.round(age * 0.6)))]);
      await q("select private.end_workflow('deal_stage')").catch(() => {});
    }
    deals.push({ id, kind });
  }
  for (let i = 0; i < size.tasks; i++) {
    const type = pick(["task", "call", "meeting", "follow_up"], i),
      at = i % 3 === 0 ? -(i % 40) - 1 : (i % 21) - 4,
      done = at < 0 && i % 4 !== 1,
      own = pick(owners, i * 3 + (i >> 3));
    await add("activities", {
      organization_id: org,
      type,
      subject: pick(
        [
          "Call to confirm budget",
          "Send product samples",
          "Site visit and measurements",
          "Follow up on quotation",
          "Prepare delivery schedule",
          "Review contract terms",
          "Introduce the after-sales team",
        ],
        i,
      ),
      description: "Fictional test activity.",
      priority: pick(["low", "medium", "high", "urgent"], i),
      status: done ? "completed" : i % 9 === 0 ? "in_progress" : "open",
      due_at: days(at, 9 + (i % 8)),
      start_at: type === "meeting" ? days(at, 9 + (i % 8)) : null,
      end_at: type === "meeting" ? days(at, 10 + (i % 8)) : null,
      location: type === "meeting" ? "Customer office" : null,
      direction: type === "call" ? pick(["inbound", "outbound"], i) : null,
      outcome: done ? "Customer agreed on the next step." : null,
      owner_id: own,
      contact_id: people[i % people.length],
      company_id: firms[i % firms.length],
      deal_id: deals[i % deals.length].id,
      completed_at: done ? days(at, 15) : null,
      created_at: days(Math.min(at, 0) - 5),
    });
  }
  return { firms, people, leads, deals };
}

const QUIET = `update public.notifications n set read_at=now() from (
  select id, row_number() over (partition by user_id order by created_at desc, id) r
  from public.notifications where organization_id=$1 and title like 'An activity was assigned%' and read_at is null
) x where x.id=n.id and x.r>5`;

/** Finishing touches on the main company. Safe to run again: it stops once leads have been converted. */
async function finish(O) {
  if (
    (await one("select count(*)::int n from public.leads where organization_id=$1 and converted_at is not null", [O])).n
  )
    return false;
  await as(ids.owner, "aal2");
  await q(
    "update public.leads set created_at=created_at - interval '1 day' where organization_id=$1 and created_at>now()",
    [O],
  );
  // The CRM gives a new lead to the person who adds it, so leads are released afterwards.
  await q("update public.leads set owner_id=null where organization_id=$1 and owner_id=$2", [O, ids.owner]);
  const acts = await q("select id from public.activities where organization_id=$1 order by created_at, id", [O]);
  const own = [ids.emp1, ids.emp2, ids.emp3, ids.emp4, ids.manager, ids.manager2, ids.admin];
  for (let i = 0; i < acts.length; i++)
    await q("update public.activities set owner_id=$2 where id=$1", [acts[i].id, pick(own, i * 3 + (i >> 3))]);
  const good = await q(
    "select l.id, l.owner_id, l.first_name, l.last_name, l.company_name, l.estimated_value from public.leads l join public.lead_statuses s on s.id=l.status_id where l.organization_id=$1 and s.category='qualified' and l.owner_id is not null order by l.created_at desc limit 14",
    [O],
  );
  for (const l of good) {
    await as(l.owner_id);
    await call("select public.convert_lead($1,$2)", [
      l.id,
      JSON.stringify({
        contact_mode: "new",
        company_mode: l.company_name ? "new" : "none",
        company: { name: l.company_name },
        create_deal: true,
        deal: { name: `${l.first_name} ${l.last_name} – New office`, value: l.estimated_value },
      }),
    ]);
  }
  await q("select set_config('request.jwt.claims','',true)");
  // Handing out the activities above sends one notice each; keep only the latest five unread.
  await q(QUIET, [O]);
  return { unassigned: true, converted: good.length };
}

try {
  if ((await q("select 1 from public.organizations where slug='desert-pearl'")).length) {
    for (const [k, [email]] of Object.entries(PEOPLE))
      ids[k] = (await one("select id from auth.users where email=$1", [email])).id;
    await db.query("begin");
    const main = (await one("select id from public.organizations where slug='desert-pearl'")).id;
    const more = await finish(main);
    await q(QUIET, [main]);
    await db.query("commit");
    console.log(
      "Test data is already there.",
      more ? `Added: ${more.converted} converted leads and leads without an owner.` : "Nothing to do.",
    );
    process.exit(0);
  }
  for (const [k, [email, name]] of Object.entries(PEOPLE)) ids[k] = await account(email, name);
  const customers = [];
  for (const c of CUSTOMERS) customers.push([c, `owner@${c[1]}.test`, await account(`owner@${c[1]}.test`, c[4])]);

  await db.query("begin");
  for (const [k, [, name]] of Object.entries(PEOPLE))
    await q("update public.profiles set full_name=$2 where id=$1", [ids[k], name]);
  for (const k of ["you", "qa"])
    await q(
      "insert into public.platform_users(user_id,role_id,status,mfa_required) values($1,(select id from public.platform_roles where key='super_admin'),'active',true)",
      [ids[k]],
    );

  // The fully used company
  const main = await organization(
    ids.qa,
    [
      "Desert Pearl Trading LLC",
      "desert-pearl",
      "Office furniture and supplies",
      "Dubai",
      "Huda Al Suwaidi",
      "enterprise",
      "active",
    ],
    PEOPLE.owner[0],
    ids.owner,
    true,
  );
  const O = main.org;
  await as(ids.owner, "aal2");
  const dep = {},
    team = {},
    branch = {};
  for (const n of ["Sales", "Customer Service", "Finance"])
    dep[n] = await add("departments", { organization_id: O, name: n, description: `${n} department` });
  for (const [code, n, a] of [
    ["DXB", "Dubai Head Office", "Business Bay, Dubai"],
    ["AUH", "Abu Dhabi Branch", "Al Reem Island, Abu Dhabi"],
    ["SHJ", "Sharjah Warehouse", "Industrial Area 4, Sharjah"],
  ])
    branch[code] = await add("workspace_branches", {
      organization_id: O,
      code,
      name: n,
      address: a,
      timezone: "Asia/Dubai",
    });
  for (const [n, lead, d] of [
    ["Corporate Sales", ids.manager, "Offices and corporate accounts"],
    ["Retail Sales", ids.manager2, "Shops, clinics and schools"],
  ])
    team[n] = await add("teams", {
      organization_id: O,
      name: n,
      description: d,
      department_id: dep.Sales,
      leader_id: lead,
    });
  const member = {};
  for (const [k, role, t, b, title] of [
    ["admin", "org_admin", null, "DXB", "Operations Administrator"],
    ["manager", "manager", "Corporate Sales", "DXB", "Corporate Sales Manager"],
    ["manager2", "manager", "Retail Sales", "AUH", "Retail Sales Manager"],
    ["emp1", "standard_user", "Corporate Sales", "DXB", "Sales Executive"],
    ["emp2", "standard_user", "Corporate Sales", "DXB", "Senior Sales Executive"],
    ["emp3", "standard_user", "Retail Sales", "AUH", "Sales Executive"],
    ["emp4", "standard_user", "Retail Sales", "SHJ", "Sales Coordinator"],
  ])
    member[k] = await add("organization_memberships", {
      organization_id: O,
      user_id: ids[k],
      role_id: main.roles[role],
      team_id: t ? team[t] : null,
      department_id: dep.Sales,
      branch_id: branch[b],
      status: "active",
      joined_at: days(-250),
      job_title: title,
    });
  for (const [n, d] of [
    ["New Year's Day", `${new Date().getFullYear() + 1}-01-01`],
    ["Company Annual Day", day(45)],
  ])
    await add("workspace_holidays", { organization_id: O, name: n, holiday_date: d });

  const cat = {};
  for (const n of ["Desks and tables", "Seating", "Storage", "Services"])
    cat[n] = await add("product_categories", { organization_id: O, name: n });
  const products = [];
  for (const [n, sku, c, price, type, unit, max] of [
    ["Executive Desk 180 cm", "DSK-EX180", "Desks and tables", 3200, "product", "unit", 10],
    ["Height-adjustable Desk", "DSK-HA140", "Desks and tables", 2450, "product", "unit", 10],
    ["Meeting Table for 10", "TBL-MT10", "Desks and tables", 5800, "product", "unit", 10],
    ["Reception Counter", "TBL-RC01", "Desks and tables", 9400, "product", "unit", 5],
    ["Ergonomic Mesh Chair", "CHR-EM01", "Seating", 890, "product", "unit", 15],
    ["Visitor Chair", "CHR-VS02", "Seating", 340, "product", "unit", 15],
    ["Lounge Sofa 3-seater", "SOF-LG03", "Seating", 4100, "product", "unit", 10],
    ["Filing Cabinet 4-drawer", "STO-FC04", "Storage", 760, "product", "unit", 10],
    ["Warehouse Rack Bay", "STO-WR10", "Storage", 1350, "product", "bay", 10],
    ["Delivery and Installation", "SRV-DLV", "Services", 650, "service", "visit", 0],
    ["Space Planning Session", "SRV-PLN", "Services", 1200, "service", "session", 20],
    ["Annual Maintenance Plan", "SRV-AMC", "Services", 5400, "service", "year", 5],
  ])
    products.push(
      await add("products", {
        organization_id: O,
        name: n,
        sku,
        category_id: cat[c],
        unit_price: price,
        item_type: type,
        unit,
        tax_rate: 5,
        max_discount_percent: max,
        description: `${n} for offices, clinics and schools.`,
        owner_id: ids.manager,
      }),
    );
  const tags = [];
  for (const [n, color] of [
    ["VIP", "amber"],
    ["Key account", "blue"],
    ["Hot", "red"],
    ["Repeat buyer", "green"],
  ])
    tags.push(await add("tags", { organization_id: O, name: n, color }));
  const campaigns = [];
  for (const [n, channel, status, budget, from, to] of [
    ["Back to Office – Instagram", "meta", "active", 18000, -70, 20],
    ["Search ads: office chairs", "google", "active", 25000, -120, 60],
    ["Dubai Furniture Expo", "event", "completed", 40000, -200, -195],
    ["Spring newsletter", "email", "completed", 3000, -260, -230],
    ["Referral reward", "referral", "paused", 8000, -90, null],
    ["New Year clearance", "website", "draft", 12000, 3, 30],
  ])
    campaigns.push(
      await add("campaigns", {
        organization_id: O,
        name: n,
        channel,
        status,
        budget,
        starts_on: day(from),
        ends_on: to === null ? null : day(to),
        utm_campaign: n.toLowerCase().replace(/[^a-z]+/g, "-"),
        owner_id: ids.manager,
      }),
    );
  for (const [key, label, ar, entity, type, options] of [
    ["floor_area", "Floor area (sqm)", "المساحة (م²)", "lead", "number", []],
    ["delivery_city", "Delivery city", "مدينة التسليم", "deal", "text", []],
    ["payment_terms", "Payment terms", "شروط الدفع", "company", "select", ["30 days", "60 days", "Advance"]],
  ])
    await q(
      "insert into public.custom_field_definitions(organization_id,key,label,label_ar,entity,field_type,options) values($1,$2,$3,$4,$5,$6,$7)",
      [O, key, label, ar, entity, type, JSON.stringify(options)],
    );
  for (const [n, c, s, b] of [
    [
      "First reply",
      "follow_up",
      "Thank you for contacting us, {{first_name}}",
      "Hi {{first_name}},\n\nThank you for your interest. When is a good time for a short call?\n\n{{sender_name}}",
    ],
    [
      "Quotation reminder",
      "follow_up",
      "Your quotation from Desert Pearl",
      "Hi {{first_name}},\n\nDid you have time to look at our quotation?\n\n{{sender_name}}",
    ],
  ])
    await add("email_templates", { organization_id: O, name: n, category: c, subject: s, body: b });

  const look = await lookups(O),
    sellers = [ids.emp1, ids.emp2, ids.emp3, ids.emp4, ids.emp1, ids.emp2, ids.manager, ids.manager2];
  const crm = await sales(
    O,
    sellers,
    { firms: 24, people: 60, leads: 150, deals: 70, tasks: 170, unassigned: true },
    look,
    { campaigns },
  );
  await finish(O);
  for (let i = 0; i < 40; i++)
    await add("notes", {
      organization_id: O,
      body: pick(
        [
          "Prefers delivery after 4 pm.",
          "Decision maker is the finance manager.",
          "Asked for a sample chair before ordering.",
          "Happy with the last order; likely to repeat.",
          "Parking permit needed for the delivery truck.",
        ],
        i,
      ),
      owner_id: pick(sellers, i),
      ...(i % 4 === 0
        ? { lead_id: crm.leads[i] }
        : i % 4 === 1
          ? { contact_id: crm.people[i] }
          : i % 4 === 2
            ? { company_id: crm.firms[i % 24] }
            : { deal_id: crm.deals[i].id }),
      created_at: days(-i * 3),
    });
  for (let i = 0; i < 48; i++)
    await q(
      "insert into public.record_tags(organization_id,tag_id,entity_type,entity_id) values($1,$2,$3,$4) on conflict do nothing",
      [O, pick(tags, i), i % 2 ? "lead" : "company", i % 2 ? crm.leads[(i * 3) % 150] : crm.firms[i % 24]],
    );

  // Quotations go through the CRM's own steps, as the person who owns the customer.
  let quotes = 0;
  for (let i = 0; i < 28; i++) {
    const at = pick([0, 1, 2, 3], i),
      who = [ids.emp1, ids.emp2, ids.emp3, ids.emp4][at],
      boss = at < 2 ? ids.manager : ids.manager2;
    await as(ids.owner, "aal2");
    const row = await one(
      "select c.id, c.company_id from public.contacts c join public.companies f on f.id=c.company_id where c.organization_id=$1 and c.owner_id=$2 and f.owner_id=$2 order by c.created_at offset $3 limit 1",
      [O, who, i >> 2],
    );
    await as(who);
    await db.query("savepoint quote");
    try {
      const id = await call("select public.create_quotation($1,$2)", [
        O,
        JSON.stringify({
          title: pick(
            [
              "Office furniture supply",
              "Reception area refresh",
              "Warehouse storage",
              "Meeting room package",
              "Annual maintenance",
            ],
            i,
          ),
          ...(row ? { contact_id: row.id, company_id: row.company_id } : {}),
          items: [
            { product_id: pick(products, i), quantity: 1 + (i % 6), discount_percent: i % 5 === 0 ? 5 : 0 },
            { product_id: pick(products, i + 4), quantity: 2 + (i % 9) },
            { product_id: products[9], quantity: 1 },
          ],
        }),
      ]);
      quotes++;
      const step = i % 7; // 0 draft, 1 waiting for approval, 2 approved, 3 rejected, 4 sent, 5 accepted, 6 declined
      if (step) await q("select public.submit_quotation($1)", [id]);
      const state = (await one("select internal_status s from public.quotations where id=$1", [id])).s;
      if (step > 1 && /pending|submit/.test(state)) {
        await as(boss);
        await q("select public.decide_quotation($1,$2,$3)", [
          id,
          step === 3 ? "rejected" : "approved",
          step === 3 ? "Discount is too high for this order." : null,
        ]);
        await as(who);
      }
      if (step > 3) await q("select public.mark_quotation_sent($1,'manual')", [id]);
      if (step > 4)
        await q("select public.record_quotation_response($1,$2,$3)", [
          id,
          step === 5 ? "accepted" : "declined",
          step === 5 ? "Approved by phone." : "Went with another supplier.",
        ]);
    } catch (e) {
      await db.query("rollback to savepoint quote");
      console.log(`quotation ${i}: ${e.message}`);
    }
  }
  await as(ids.owner, "aal2");
  let goals = 0;
  for (const g of [
    { metric: "leads", period: "month", scope: "organization", target: "40" },
    { metric: "deals_won", period: "quarter", scope: "organization", target: "12" },
    { metric: "deals_won", period: "month", scope: "team", ref: team["Corporate Sales"], target: "4" },
    { metric: "leads", period: "month", scope: "employee", ref: member.emp1, target: "10" },
  ]) {
    await db.query("savepoint goal");
    try {
      await q("select public.set_workspace_goal($1,$2)", [O, JSON.stringify(g)]);
      goals++;
    } catch (e) {
      await db.query("rollback to savepoint goal");
      console.log(`goal: ${e.message}`);
    }
  }

  // Customers for the Super Admin
  const orgs = [[O, main.sub, "enterprise", true, 10, "paid", ids.owner]];
  for (const [c, email, ownerId] of customers) {
    const made = await organization(ids.qa, c, email, ownerId, c[5] === "enterprise");
    await as(ownerId, "aal2");
    if (c[8] !== "cancelled")
      await sales(
        made.org,
        [ownerId],
        { firms: 6, people: 10, leads: 18, deals: 10, tasks: 10 },
        await lookups(made.org),
      );
    orgs.push([made.org, made.sub, c[5], c[5] === "enterprise", c[7], c[8], ownerId]);
  }
  await as(ids.qa, "aal2");
  const price = { starter: 199, professional: 499, enterprise: 12990 };
  let invoices = 0;
  for (const [org, sub, pack, annual, months, state] of orgs) {
    await q("update public.organizations set created_at=$2 where id=$1", [org, days(-months * 30 - 3)]);
    if (state === "trial" || state === "expired") continue;
    for (let m = annual ? 0 : Math.min(months, 5); m >= 0; m--) {
      const start = annual ? -months * 30 : -m * 30 - 12;
      const id = await call("select public.save_invoice($1)", [
        JSON.stringify({
          organization_id: org,
          subscription_id: sub,
          currency: "AED",
          issue: true,
          issue_date: day(start),
          due_date: day(start + 14),
          items: [
            {
              description: `AJIX CRM ${pack} – ${annual ? "annual" : "monthly"} subscription`,
              quantity: 1,
              unit_price: price[pack],
              tax_rate: 5,
            },
          ],
        }),
      ]);
      invoices++;
      const total = price[pack] * 1.05,
        last = m === 0;
      const amount =
        !last || state === "paid"
          ? total
          : state === "part-paid"
            ? 250
            : m <= 1 && ["overdue", "suspended", "cancelled"].includes(state)
              ? 0
              : total;
      if (amount && !(state === "overdue" && m === 1))
        await q("select public.record_invoice_payment($1,$2,$3,$4,$5,null)", [
          id,
          amount.toFixed(2),
          pick(["bank_transfer", "card", "cheque"], invoices),
          `TRX-${7000 + invoices}`,
          day(Math.min(start + 9, -1)),
        ]);
    }
    if (state === "suspended") {
      await q("select public.change_subscription($1,'suspend')", [org]);
    }
    if (state === "cancelled")
      await q("select public.change_subscription($1,'cancel',$2)", [
        org,
        JSON.stringify({ reason: "Company closed its events business." }),
      ]);
  }
  await q("select public.change_subscription($1,'expire')", [orgs[7][0]]);

  let tickets = 0;
  for (const [i, subject, category, priority, body, status] of [
    [
      0,
      "Cannot find where to import old customers",
      "general",
      "normal",
      "We have an Excel list of 900 customers. Where do we import it?",
      "resolved",
    ],
    [
      0,
      "Quotation PDF shows the wrong logo",
      "bug",
      "high",
      "The PDF still has our old logo after we changed it.",
      "in_progress",
    ],
    [
      0,
      "Please add WhatsApp messages",
      "feature_request",
      "low",
      "Our team talks to customers on WhatsApp all day.",
      "open",
    ],
    [1, "How long is the trial?", "billing", "normal", "We need two more weeks to decide.", "open"],
    [2, "We were charged twice", "billing", "urgent", "The bank statement shows two payments this month.", "open"],
    [
      2,
      "Driver cannot sign in",
      "account",
      "high",
      "He gets a message that his account is not active.",
      "waiting_on_customer",
    ],
    [
      3,
      "Account suspended by mistake",
      "billing",
      "urgent",
      "We paid by cheque last week. Please open our account.",
      "open",
    ],
    [4, "Need a report by vehicle type", "feature_request", "low", "Can we group deals by a custom field?", "closed"],
    [6, "Add 20 more users", "account", "normal", "We are opening a new branch in January.", "in_progress"],
    [
      8,
      "Arabic names look reversed in export",
      "bug",
      "normal",
      "The exported file shows some names in the wrong order.",
      "open",
    ],
  ]) {
    // A suspended customer cannot open a ticket, so staff record the phone call.
    if (orgs[i][5] === "suspended") await as(ids.qa, "aal2");
    else await as(orgs[i][6]);
    const id = await call("select public.create_support_ticket($1,$2,$3,$4,$5)", [
      orgs[i][0],
      subject,
      category,
      priority,
      body,
    ]);
    tickets++;
    if (status !== "open") {
      await as(ids.qa, "aal2");
      await q("select public.reply_support_ticket($1,$2,false)", [
        id,
        "Thank you for telling us. We are looking into it and will update you here.",
      ]);
      await q("update public.support_tickets set status=$2, resolution=$3, resolved_at=$4 where id=$1", [
        id,
        status,
        /resolved|closed/.test(status) ? "Explained and confirmed with the customer." : null,
        /resolved|closed/.test(status) ? new Date() : null,
      ]);
    }
    await q("update public.support_tickets set created_at=$2 where id=$1", [id, days(-tickets * 2)]);
  }
  for (const [title, body, kind, n] of [
    ["Planned maintenance on Friday", "AJIX CRM may be slow between 1 am and 2 am.", "maintenance", 6],
    ["New: choose your quotation design", "Pick one of four designs in Settings.", "feature", 30],
  ])
    await add("platform_announcements", {
      title,
      body,
      kind,
      audience: "global",
      is_published: true,
      created_by: ids.qa,
      ends_at: days(n),
    });
  await q("select set_config('request.jwt.claims','',true)");
  await db.query("commit");
  console.log(
    `Done: 1 full company, ${customers.length} other customers, ${quotes} quotations, ${goals} goals, ${invoices} invoices, ${tickets} tickets.`,
  );
} catch (error) {
  await db.query("rollback").catch(() => {});
  console.error(
    "Nothing was saved:",
    error.message,
    error.where ?? "",
    error.stack?.match(/seed-testing[^)]*/g)?.join(" ") ?? "",
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
