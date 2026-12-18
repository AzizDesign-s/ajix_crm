// Creates (or promotes) the first AJIX Super Admin.
//   npm run bootstrap:super-admin -- --email you@company.com [--name "Your Name"] [--force]
// If no account exists, an invitation email is sent through Supabase Auth
// (requires Supabase SMTP). If email delivery fails, a one-time password
// recovery link is printed instead. No fixed password is ever created.
import { arg, loadEnv, requireEnv } from "./lib/env.mjs";
import { adminClient, findUserByEmail } from "./lib/supabase-admin.mjs";

loadEnv();
requireEnv("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_APP_URL");
const email = arg("email")?.trim().toLowerCase();
const name = arg("name");
if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
  console.error('Usage: npm run bootstrap:super-admin -- --email you@company.com [--name "Your Name"]');
  process.exit(1);
}
const admin = adminClient();
const appUrl = process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

const { data: role, error: roleError } = await admin
  .from("platform_roles")
  .select("id")
  .eq("key", "super_admin")
  .single();
if (roleError || !role) {
  console.error("The super_admin role was not found. Run the database migrations first (npm run db:migrate).");
  process.exit(1);
}
const { count } = await admin
  .from("platform_users")
  .select("user_id", { count: "exact", head: true })
  .eq("role_id", role.id)
  .eq("status", "active");
if ((count ?? 0) > 0 && arg("force") !== "true") {
  console.error(
    "An active Super Admin already exists. Invite more staff from Super Admin → Platform Users, or pass --force.",
  );
  process.exit(1);
}

let user = await findUserByEmail(admin, email);
let link = null;
if (!user) {
  const invited = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: name ?? null },
    redirectTo: `${appUrl}/en/reset-password`,
  });
  if (invited.error) {
    const created = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: name ?? null },
    });
    if (created.error) {
      console.error(`Could not create the user: ${created.error.message}`);
      process.exit(1);
    }
    user = created.data.user;
    const recovery = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${appUrl}/en/reset-password` },
    });
    link = recovery.data?.properties?.action_link ?? null;
  } else {
    user = invited.data.user;
  }
}
const { error } = await admin
  .from("platform_users")
  .upsert({ user_id: user.id, role_id: role.id, status: "active", mfa_required: true }, { onConflict: "user_id" });
if (error) {
  console.error(`Could not grant the Super Admin role: ${error.message}`);
  process.exit(1);
}
if (name) await admin.from("profiles").update({ full_name: name }).eq("id", user.id);
console.log(`\n${email} is now an AJIX Super Admin.`);
if (link)
  console.log(
    `\nEmail delivery is not available. Open this one-time link to set a password (keep it private):\n${link}`,
  );
else console.log("Check the inbox for the invitation / sign in with the existing password.");
console.log(`Then sign in at ${appUrl}/en/login — two-factor authentication enrolment is required.`);
