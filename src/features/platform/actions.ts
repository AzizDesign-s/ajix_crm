"use server";

import { getAccessSummary } from "@/lib/auth/session";

import { z } from "zod";
import { publicEnv } from "@/config/env";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { requirePlatformAction } from "@/lib/auth/platform";
import { renderTemplate, sendEmail } from "@/lib/email/resend";
import { createClient } from "@/lib/supabase/server";
import {
  announcementSchema,
  packageSchema,
  packageVersionSchema,
  paymentSchema,
  platformInviteSchema,
  provisionSchema,
} from "@/lib/validation/schemas";

import { deliverProvisioningInvite, provisioningDelivery } from "./provisioning-delivery";

const id = z.string().uuid();

function invitationLink(token: string, locale: "en" | "ar") {
  return publicEnv.NEXT_PUBLIC_APP_URL + "/" + locale + "/accept-invite?token=" + encodeURIComponent(token);
}

async function emailInvite(
  token: string,
  email: string,
  label: string,
  name?: string | null,
  locale: "en" | "ar" = "en",
) {
  const link = invitationLink(token, locale);
  const vars = {
    name: name ?? email,
    organization: label,
    inviter: "AJIX",
    link,
    expires: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  };
  const body = renderTemplate(
    "Hello {{name}},\n\nYou have been invited to {{organization}} on AJIX CRM.\n\nAccept the invitation: {{link}}\n\nThis link expires on {{expires}}.",
    vars,
  );
  const result = await sendEmail({
    to: email,
    subject: `Your AJIX CRM invitation — ${label}`,
    text: body.text,
    html: body.html,
  });
  return { link, emailed: result.status === "sent", delivery: result.status };
}

/* ------------------------------ Organizations ----------------------------- */

export async function provisionOrganization(input: unknown, delivery: unknown) {
  return runAction(async () => {
    await requirePlatformAction("organizations.manage");
    const mode = parseInput(provisioningDelivery, delivery);
    const data = parseInput(provisionSchema, input);
    const supabase = await createClient();
    const result = unwrap(
      await supabase.rpc("provision_organization", {
        p: { ...data, owner: { email: data.owner_email, full_name: data.owner_name ?? null } },
      }),
      "provision",
    ) as { organization_id: string; invitation_token: string };
    const deliveryStatus = await deliverProvisioningInvite(
      mode,
      async () =>
        (await emailInvite(result.invitation_token, data.owner_email, data.name, data.owner_name, data.default_locale))
          .delivery,
    );
    return {
      id: result.organization_id,
      inviteLink: invitationLink(result.invitation_token, data.default_locale),
      delivery: deliveryStatus,
    };
  }, "Organization created");
}

export async function setOrganizationStatus(orgId: string, status: string, reason?: string) {
  return runAction(async () => {
    await requirePlatformAction("organizations.manage");
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("set_organization_status", {
        p_org: id.parse(orgId),
        p_status: z.enum(["active", "suspended", "archived", "offboarding"]).parse(status),
        p_reason: reason?.trim() || null,
      }),
      "setOrgStatus",
    );
    return undefined;
  }, "Status updated");
}

export async function purgeOrganization(orgId: string, confirmSlug: string) {
  return runAction(async () => {
    await requirePlatformAction("organizations.delete");
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("purge_organization", {
        p_org: id.parse(orgId),
        p_confirm_slug: z.string().min(2).parse(confirmSlug),
      }),
      "purgeOrg",
    );
    return undefined;
  }, "Organization data purged");
}

export async function changeSubscription(orgId: string, action: string, payload: Record<string, unknown> = {}) {
  return runAction(async () => {
    await requirePlatformAction("subscriptions.manage");
    const a = z
      .enum([
        "activate",
        "start_trial",
        "renew",
        "change_package",
        "cancel_scheduled_change",
        "update_limits",
        "suspend",
        "reactivate",
        "expire",
        "cancel",
        "new_subscription",
      ])
      .parse(action);
    const clean = Object.fromEntries(
      Object.entries(payload).filter(([, v]) => v !== "" && v !== undefined && v !== null),
    );
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("change_subscription", { p_org: id.parse(orgId), p_action: a, p: clean }),
      "changeSubscription",
    );
    return undefined;
  }, "Subscription updated");
}

export async function setEntitlement(orgId: string, moduleKey: string, grantType: string, reason?: string) {
  return runAction(async () => {
    await requirePlatformAction("modules.manage");
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("set_module_entitlement", {
        p_org: id.parse(orgId),
        p_module: z
          .string()
          .regex(/^[a-z_]+$/)
          .parse(moduleKey),
        p_grant_type: grantType === "clear" ? null : z.enum(["grant", "revoke"]).parse(grantType),
        p_reason: reason?.trim() || null,
      }),
      "setEntitlement",
    );
    return undefined;
  }, "Entitlement updated");
}

export async function resendOwnerInvite(orgId: string, email: string) {
  return runAction(async () => {
    await requirePlatformAction("organizations.manage");
    const supabase = await createClient();
    const ownerRole = unwrap(
      await supabase.rpc("platform_organization_owner_role", { p_org: id.parse(orgId) }),
      "readPlatformOwnerRole",
    );
    if (!ownerRole) throw new ActionError("An active organization with an administrator role is required.", "missing");
    const { data: org } = await supabase.from("organizations").select("name, default_locale").eq("id", orgId).single();
    const token = unwrap(
      await supabase.rpc("create_org_invitation", {
        p_org: orgId,
        p_email: z.string().email().parse(email),
        p_role_id: ownerRole as string,
      }),
      "invite",
    ) as string;
    const r = await emailInvite(
      token,
      email,
      org?.name ?? "AJIX CRM",
      null,
      (org?.default_locale as "en" | "ar") ?? "en",
    );
    return { inviteLink: r.link, emailed: r.emailed };
  }, "Invitation created");
}

export async function setOrgFeatureFlag(orgId: string, flagKey: string, enabled: boolean | null) {
  return runAction(async () => {
    await requirePlatformAction("settings.manage");
    const supabase = await createClient();
    if (enabled === null)
      unwrap(
        await supabase
          .from("organization_feature_flags")
          .delete()
          .eq("organization_id", id.parse(orgId))
          .eq("flag_key", flagKey),
      );
    else
      unwrap(
        await supabase
          .from("organization_feature_flags")
          .upsert({ organization_id: id.parse(orgId), flag_key: flagKey, is_enabled: enabled }),
      );
    return undefined;
  });
}

/* -------------------------------- Packages -------------------------------- */

export async function savePackage(input: Record<string, unknown>, packageId?: string) {
  return runAction(async () => {
    const access = await requirePlatformAction("packages.manage");
    const data = parseInput(packageSchema, input);
    const supabase = await createClient();
    if (packageId) {
      const { key: _key, ...rest } = data;
      void _key;
      unwrap(
        await supabase.from("packages").update(rest).eq("id", id.parse(packageId)).select("id").single(),
        "updatePackage",
      );
      return { id: packageId };
    }
    const row = unwrap(
      await supabase
        .from("packages")
        .insert({ ...data, created_by: access.userId })
        .select("id")
        .single(),
      "createPackage",
    );
    return { id: row.id as string };
  }, "Package saved");
}

/** Creates a new draft version (or updates the current draft). Published versions are immutable in the database. */
export async function savePackageVersion(packageId: string, input: unknown, versionId?: string) {
  return runAction(async () => {
    const access = await requirePlatformAction("packages.manage");
    const data = parseInput(packageVersionSchema, input);
    const supabase = await createClient();
    const pkg = id.parse(packageId);
    const fields = {
      currency: data.currency,
      monthly_price: data.monthly_price ?? null,
      annual_price: data.annual_price ?? null,
      user_limit: data.user_limit ?? null,
      storage_limit_mb: data.storage_limit_mb ?? null,
      trial_days: data.trial_days,
      notes: data.notes ?? null,
    };
    let vid = versionId ? id.parse(versionId) : null;
    if (vid) {
      const { data: existing } = await supabase.from("package_versions").select("is_published").eq("id", vid).single();
      if (existing?.is_published)
        throw new ActionError("Published versions cannot be changed. Create a new version instead.", "immutable");
      unwrap(
        await supabase.from("package_versions").update(fields).eq("id", vid).select("id").single(),
        "updateVersion",
      );
      unwrap(await supabase.from("package_version_modules").delete().eq("package_version_id", vid));
    } else {
      const { data: last } = await supabase
        .from("package_versions")
        .select("version")
        .eq("package_id", pkg)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();
      const row = unwrap(
        await supabase
          .from("package_versions")
          .insert({ ...fields, package_id: pkg, version: (last?.version ?? 0) + 1, created_by: access.userId })
          .select("id")
          .single(),
        "createVersion",
      );
      vid = row.id as string;
    }
    const modules = Object.entries(data.modules)
      .filter(([, v]) => v !== "none")
      .map(([module_key, inclusion]) => ({ package_version_id: vid!, module_key, inclusion }));
    if (modules.length) unwrap(await supabase.from("package_version_modules").insert(modules), "versionModules");
    if (data.publish) {
      unwrap(
        await supabase
          .from("package_versions")
          .update({ is_published: true, published_at: new Date().toISOString() })
          .eq("id", vid)
          .select("id")
          .single(),
        "publishVersion",
      );
      unwrap(
        await supabase.from("packages").update({ current_version_id: vid }).eq("id", pkg).select("id").single(),
        "setCurrentVersion",
      );
    }
    return { id: vid };
  }, "Version saved");
}

export async function updateModuleRegistry(moduleKey: string, patch: { is_available?: boolean; description?: string }) {
  return runAction(async () => {
    await requirePlatformAction("modules.manage");
    const key = z
      .string()
      .regex(/^[a-z_]+$/)
      .parse(moduleKey);
    const change = parseInput(
      z.object({ is_available: z.boolean().optional(), description: z.string().trim().max(500).optional() }).strict(),
      patch,
    );
    const supabase = await createClient();
    if (change.is_available !== undefined) {
      const current = unwrap(await supabase.from("modules").select("category").eq("key", key).single(), "readModule");
      if (current.category === "system") throw new ActionError("System modules are always enabled.", "system_module");
      if (change.is_available) {
        const deps = unwrap(
          await supabase.from("module_dependencies").select("depends_on").eq("module_key", key),
          "moduleDependencies",
        );
        if (deps.length) {
          const prerequisites = unwrap(
            await supabase
              .from("modules")
              .select("key,category,is_available")
              .in(
                "key",
                deps.map((d) => d.depends_on),
              ),
            "modulePrerequisites",
          );
          if (
            deps.some(
              (d) => !prerequisites.some((m) => m.key === d.depends_on && (m.category === "system" || m.is_available)),
            )
          ) {
            throw new ActionError("Enable prerequisite modules before enabling this module.", "dependency_unavailable");
          }
        }
      }
    }
    unwrap(await supabase.from("modules").update(change).eq("key", key).select("key").single(), "updateModule");
    return undefined;
  }, "Module updated");
}

/* --------------------------------- Billing -------------------------------- */

export async function setInvoiceStatus(invoiceId: string, action: "issue" | "void", reason?: string) {
  return runAction(
    async () => {
      await requirePlatformAction("billing.manage");
      const supabase = await createClient();
      unwrap(
        await supabase.rpc("set_invoice_status", {
          p_invoice_id: id.parse(invoiceId),
          p_action: z.enum(["issue", "void"]).parse(action),
          p_reason: reason?.trim() || null,
        }),
        "invoiceStatus",
      );
      return undefined;
    },
    action === "issue" ? "Invoice issued" : "Invoice voided",
  );
}

export async function recordPayment(invoiceId: string, input: Record<string, unknown>) {
  return runAction(async () => {
    await requirePlatformAction("billing.manage");
    const data = parseInput(paymentSchema, input);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("record_invoice_payment", {
        p_invoice_id: id.parse(invoiceId),
        p_amount: data.amount,
        p_method: data.method,
        p_reference: data.reference ?? null,
        p_paid_on: data.paid_on ?? new Date().toISOString().slice(0, 10),
        p_notes: data.notes ?? null,
      }),
      "recordPayment",
    );
    return undefined;
  }, "Payment recorded");
}

export async function addCredit(invoiceId: string, amount: number, reason: string) {
  return runAction(async () => {
    await requirePlatformAction("billing.manage");
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("add_invoice_credit", {
        p_invoice_id: id.parse(invoiceId),
        p_amount: z.coerce.number().positive().parse(amount),
        p_reason: z.string().trim().min(3).max(500).parse(reason),
      }),
      "addCredit",
    );
    return undefined;
  }, "Credit added");
}

/* ------------------------------ Platform users ---------------------------- */

export async function invitePlatformUser(input: Record<string, unknown>) {
  return runAction(async () => {
    await requirePlatformAction("platform_users.manage");
    const data = parseInput(platformInviteSchema, input);
    const supabase = await createClient();
    const token = unwrap(
      await supabase.rpc("create_platform_invitation", {
        p_email: data.email,
        p_platform_role_id: data.platform_role_id,
        p_full_name: data.full_name ?? null,
      }),
      "platformInvite",
    ) as string;
    const r = await emailInvite(token, data.email, "the AJIX platform team", data.full_name);
    return { inviteLink: r.link, emailed: r.emailed };
  }, "Invitation created");
}

export async function updatePlatformUser(
  userId: string,
  patch: { role_id?: string; status?: "active" | "deactivated"; mfa_required?: boolean },
) {
  return runAction(async () => {
    const access = await requirePlatformAction("platform_users.manage");
    if (userId === access.userId) throw new ActionError("You cannot change your own platform access.", "rule");
    if ((await getAccessSummary())?.aal !== "aal2")
      throw new ActionError("Verify two-factor authentication first.", "mfa_required");
    const data = z
      .object({
        role_id: id.optional(),
        status: z.enum(["active", "deactivated"]).optional(),
        mfa_required: z.boolean().optional(),
      })
      .parse(patch);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("update_platform_staff_access", {
        p_user: id.parse(userId),
        p_role: data.role_id ?? null,
        p_status: data.status ?? null,
        p_mfa: data.mfa_required ?? null,
      }),
      "updatePlatformUser",
    );
    return undefined;
  }, "User updated");
}

/* ----------------------------- Jobs and flags ----------------------------- */

export async function retryJob(jobId: string) {
  return runAction(async () => {
    await requirePlatformAction("integrations.manage");
    const supabase = await createClient();
    unwrap(await supabase.rpc("retry_job", { p_job_id: id.parse(jobId) }), "retryJob");
    return undefined;
  }, "Job re-queued");
}

export async function setFeatureFlag(key: string, enabled: boolean) {
  return runAction(async () => {
    const access = await requirePlatformAction("settings.manage");
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("feature_flags")
        .update({ is_enabled: enabled, updated_by: access.userId })
        .eq(
          "key",
          z
            .string()
            .regex(/^[a-z0-9_.-]+$/)
            .parse(key),
        )
        .select("key")
        .single(),
      "setFlag",
    );
    return undefined;
  });
}

export async function createFeatureFlag(key: string, description: string) {
  return runAction(async () => {
    const access = await requirePlatformAction("settings.manage");
    const supabase = await createClient();
    unwrap(
      await supabase.from("feature_flags").insert({
        key: z
          .string()
          .regex(/^[a-z0-9_.-]{2,60}$/, "Use lowercase letters, digits, dots, dashes")
          .parse(key),
        description: description.slice(0, 300),
        updated_by: access.userId,
      }),
      "createFlag",
    );
    return undefined;
  }, "Flag created");
}

export async function savePlatformSetting(key: string, value: unknown) {
  return runAction(async () => {
    const access = await requirePlatformAction("settings.manage");
    const supabase = await createClient();
    unwrap(
      await supabase.from("platform_settings").upsert({
        key: z
          .string()
          .regex(/^[a-z0-9_.]+$/)
          .parse(key),
        value,
        updated_by: access.userId,
      }),
      "saveSetting",
    );
    return undefined;
  }, "Setting saved");
}

/* ------------------------------ Announcements ----------------------------- */

export async function saveAnnouncement(input: Record<string, unknown>) {
  return runAction(async () => {
    const access = await requirePlatformAction("announcements.manage");
    const data = parseInput(announcementSchema, input);
    if (data.audience === "organization" && !data.organization_id)
      throw new ActionError("Choose an organization.", "validation", { organization_id: "Choose an organization." });
    const supabase = await createClient();
    unwrap(
      await supabase.from("platform_announcements").insert({
        ...data,
        organization_id: data.audience === "organization" ? data.organization_id : null,
        starts_at: data.starts_at ?? new Date().toISOString(),
        ends_at: data.ends_at ?? null,
        created_by: access.userId,
      }),
      "saveAnnouncement",
    );
    return undefined;
  }, "Announcement saved");
}

export async function setAnnouncementPublished(announcementId: string, published: boolean) {
  return runAction(async () => {
    await requirePlatformAction("announcements.manage");
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("platform_announcements")
        .update({ is_published: published })
        .eq("id", id.parse(announcementId))
        .select("id")
        .single(),
      "publishAnnouncement",
    );
    return undefined;
  });
}

export async function deleteAnnouncement(announcementId: string) {
  return runAction(async () => {
    await requirePlatformAction("announcements.manage");
    const supabase = await createClient();
    unwrap(await supabase.from("platform_announcements").delete().eq("id", id.parse(announcementId)));
    return undefined;
  });
}
