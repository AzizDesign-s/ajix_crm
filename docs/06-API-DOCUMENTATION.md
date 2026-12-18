# 06 — API Documentation

Most application mutations are **server actions** (in `src/features/*/actions.ts`). They are called from the UI and are not a public API. The HTTP routes below are what external systems and the browser call directly.

Every response carries an `x-request-id` header. Errors have this shape:

```json
{ "error": { "code": "forbidden", "message": "Forbidden", "requestId": "…" } }
```

## Public / machine endpoints

### `POST /api/public/forms/{publicKey}` — website lead capture
- Content type: `application/json` or form data.
- Fields: `first_name`, `last_name`, `full_name`, `email`, `phone`, `company_name`, `job_title`, `city`, `message`, `utm` (object), `website_url` (honeypot — must be empty).
- An email or a phone number is required.
- Protection:
  - CORS: the `Origin` header must be in the form's allowed origins. An empty list allows any origin.
  - Rate limit: 10 submissions per 10 minutes per IP and form.
  - Validation: Zod. A filled honeypot gets a fake success response and nothing is stored.
  - The organization must be active and the Marketing module enabled.
- Responses: `200 { ok, message }`, `400`, `404`, `422`, `429`, `503` (service role not configured).
- `OPTIONS` answers the CORS preflight.

### `GET|POST /api/webhooks/meta` — Meta Lead Ads
- `GET` is the verification handshake (`hub.mode`, `hub.verify_token`, `hub.challenge`).
- `POST`:
  - Checks `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with `META_APP_SECRET`, constant-time comparison).
  - Each `leadgen` change is registered in `webhook_events` idempotently on `(provider, event_id)`.
  - The connected page is resolved by page and form id.
  - The lead is fetched from the Graph API using the page token (stored AES-256-GCM encrypted).
  - The lead is created with duplicate detection.
  - Failures are recorded on the event and are visible under Marketing → Webhook logs and Super Admin → Integrations.

### `GET|POST /api/cron/maintenance` — scheduled work
- Header: `Authorization: Bearer $CRON_SECRET`.
- Runs maintenance, the automation queue, and background jobs.
- Returns a JSON summary. `401` without the secret, `503` if not configured.

### `GET /api/health`
Returns `{ status, version, supabase, integrations }`. `integrations` contains booleans only, never values. Status code is `200` when Supabase Auth is reachable, `503` otherwise.

## Authenticated endpoints (session cookie)

| Route | Purpose | Authorization |
| --- | --- | --- |
| `GET /api/auth/callback?code=&next=` | Supabase email-link exchange (password reset). `next` must be a same-site path. | — |
| `GET /api/export/{leads\|contacts\|companies\|deals\|products}` | CSV export (current filters), audit logged via `log_data_export` | `{entity}.export` + RLS |
| `GET /api/imports/{id}/errors` | Error rows of an import as CSV | RLS on `import_jobs` |
| `GET /api/quotations/{id}/pdf?version=&locale=` | Quotation PDF (EN/AR) | RLS on quotations |
| `GET /api/invoices/{id}/pdf?locale=` | Subscription invoice PDF | Billing staff, or customer admins for issued invoices (RLS) |
| `GET /api/reports/{key}` | Report data as CSV | `reports.read` + RLS |
| `GET /api/admin/analytics.csv` | Platform 24-month analytics | Platform `analytics.read` |

## Embedding a website form

Super Admin and Marketing → Web forms show a copy-paste snippet. Minimal example:

```html
<form id="lead">
  <input name="first_name" required />
  <input name="email" type="email" />
  <input name="website_url" style="display:none" tabindex="-1" autocomplete="off" />
  <button>Send</button>
</form>
<script>
  document.getElementById("lead").addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("https://YOUR-APP/api/public/forms/PUBLIC_KEY", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
    });
    alert((await res.json()).message ?? "Sent");
  });
</script>
```
