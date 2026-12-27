# Restricted invitation readiness

An AAL2 platform capacity reviewer can call `preview_restricted_invitation` (migration 10800) for a proposed Lite or Billing invitation. It takes workspace, subscription and role IDs, the proposed license class, and an optional Lite task-status flag. It accepts no email or token. It reads the active workspace/subscription, eligible role, runtime flag, armed current approved class capacity, and active membership usage. A result of `requires_invitation_lifecycle` means the known prerequisites pass, **not** that an invitation can be created. All results report `reservation_enabled: false`. Runtime remains off by default.

## Before enabling restricted invitations

1. Model a private reservation tied to the invitation, subscription, package version, class, approval timestamp/generation and expiry. A class-capacity guard must count live reservations and active assignments under the same organization and approval lock order used by the restricted membership lifecycle. Creation, expiry/revoke/reissue and rollback must preserve capacity, including concurrent creation / member conversion.
2. Add an explicit, restricted reservation/issuance RPC. Revalidate requester authorization and MFA, current plan/approval/runtime, eligible role and Lite task scope, duplicate membership/invite, and new-recipient eligibility inside that transaction. Keep ordinary invitations Full-only until the restricted path has negative cross-tenant and concurrency coverage. Do not relax the Full-only constraint alone.
3. Bind acceptance to the existing invite token and exact authenticated email (with required MFA for class access or before activation). Recheck invite state, tenant, role, runtime, subscription, approval generation, class and reservation under the same locks. Add a purpose-built private, transaction-bound creation ticket compatible with the membership trigger; never allow a direct restricted insert or create a momentary Full membership. Atomically consume the reservation, create the restricted membership and its grant, mark the invitation accepted, and audit.
4. Verify wrong-account, expired/replayed/revoked tokens, stale approval, changes to plan/role/runtime, capacity races, failed membership creation rollback, and Full/Platform invitation regression. Keep external delivery out of these tests.

This preflight does not modify invitation acceptance, create a reservation, enable runtime, send an email, or grant workspace access.

## Link-only invitation lifecycle (10870)

The original preflight remains a read-only estimate, not a link generator. A separate audited workflow now supports confirmed existing Auth users only:

- `issue_restricted_license_link` creates a 48-hour reservation, requires the exact current approved generation and role, and returns the one-time code once. Construct the native link as `/<locale>/restricted/accept#<code>`; the fragment keeps the code out of HTTP request URLs. No email is sent by this workflow.
- `revoke_restricted_license_link` cancels a pending link. Pending, unexpired reservations count against the same reviewed capacity as active members and existing-member conversions.
- `accept_restricted_license_link` is called from the dedicated redemption page after the exact invited account completes MFA. It never creates an Auth account or a temporary Full membership. It atomically consumes the reservation and records restricted access.
- The runtime remains disabled by default, and the ordinary Full invitation flow stays separate. Existing links do not bypass current plan, role, grant, capacity or runtime checks.

Issuance and revocation are available in the platform subscription’s Restricted invitation links panel. It displays a link only once and lists only masked recipients. The dedicated route provides redemption. There is no provider delivery, self-signup, or automatic rollout.

## New-identity enrollment: deliberately deferred

The platform's **New account enrollment unavailable** panel checks workspace/role/capacity through the already authorized, read-only link preflight. **Passing only means existing link prerequisites currently pass.** It never creates an invitation, allocates a seat, looks up an address, creates a user, or sends mail. It has no email or invitation-token input and does not change the runtime switch. Confirmed existing accounts continue using the separate reserved link and MFA workflow.

To enable a future controlled enrollment flow, verify these gates in a dedicated Supabase test project first:

1. **Mailbox proof, not just a bearer link.** Verify the exact project's Auth confirmation settings, approved callback URLs, and sandbox SMTP deliverability. The recipient must confirm through a message sent specifically to the reserved email address. An administratively pre-confirmed user or possession of a manually distributed CRM link is not proof for this new-account route. The current ordinary Full invitation implementation is not suitable for reuse.
2. **Invite-first server gate.** Bind a one-time, rate-limited enrollment transaction to a private current reservation under the same tenant, subscription, role, class, approval generation, and expiry checks as restricted link issuance. No public signup access, account enumeration, user creation before live authorization, or email substitution. Record the enrollment proof by trusted verification method and authentication identity, not by browser flags.
3. **Keep secrets out of navigation and logs.** Initial restricted invite secrets belong in a fragment or protected request body, not request URL/query, analytics, audit, operator-visible history, or the authentication redirect. Use a separate short-lived, server-bound correlation for the confirmation callback, validate the callback target against fixed same-origin routes, and invalidate either step on expiry/revoke.
4. **Access only at atomic redemption.** Recheck the same verified mailbox and reserved identity, current eligibility and capacity under locks, and a completed MFA session before granting exactly the reserved restricted class. Conflicts, disabled runtime, or failed verification leave no workspace membership and never fall back to a temporary Full membership. Test duplicate requests, wrong-account and expired/revoked links, provider timeout/failure, and capacity races.
