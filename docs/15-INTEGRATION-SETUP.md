# 15 — Integration Setup

Every integration is optional. When one is not configured, the app says so (Super Admin → Integrations shows a status for each) instead of pretending to work.

## Email — Resend

1. Create an account at https://resend.com, verify your sending domain (DNS records), and create an API key.
2. Set `RESEND_API_KEY=re_…` and `EMAIL_FROM="AJIX CRM <crm@yourdomain.com>"`.

Used for:
- invitation emails
- quotation emails (PDF attached)
- "Send email" from records
- automation "send email from template" jobs

Without Resend:
- Invitation links are shown on screen to the inviter, to be shared manually.
- Sending email is blocked with a clear message.
- The email log records `not_configured`.

**There is no inbound email sync.** The email log contains only messages sent from AJIX CRM.

## Scheduled jobs — cron

1. Set `CRON_SECRET` (16+ random characters) and `SUPABASE_SERVICE_ROLE_KEY`.
2. `vercel.json` schedules `/api/cron/maintenance` **daily at 02:00 UTC**. This is the limit on the Vercel Hobby plan. On Vercel Pro, change the schedule to every 15 minutes (`*/15 * * * *`), or call the endpoint from any external scheduler:
   ```
   POST https://YOUR-APP/api/cron/maintenance
   Authorization: Bearer YOUR_CRON_SECRET
   ```
3. Locally: `npm run jobs:run` (with the app running).

Automations also run immediately after user actions, so a daily cron mainly handles date-based work: trial and period ends, renewal reminders, overdue tasks and invoices, and expirations.

## Meta Lead Ads (Facebook / Instagram lead forms)

Requires a Meta developer app with the **Webhooks** product and the `leads_retrieval`, `pages_show_list`, `pages_manage_metadata`, and `pages_read_engagement` permissions. Advanced access needs Meta App Review.

1. Set on the server:
   - `META_APP_SECRET` (App settings → Basic)
   - `META_WEBHOOK_VERIFY_TOKEN` (any random string)
   - `INTEGRATION_ENCRYPTION_KEY` (32 bytes, base64)
   - `SUPABASE_SERVICE_ROLE_KEY`
2. Meta App → Webhooks → **Page** object:
   - callback URL `https://YOUR-APP/api/webhooks/meta`
   - verify token = `META_WEBHOOK_VERIFY_TOKEN`
   - subscribe to the `leadgen` field
3. Subscribe the Facebook Page to your app. With the Graph API: `POST /{page-id}/subscribed_apps?subscribed_fields=leadgen` using a page access token.
4. In AJIX CRM: **Marketing → Meta Lead Ads → Connect page**. Enter:
   - the Page ID
   - a long-lived **Page access token** (stored encrypted)
   - optional form IDs (empty = all forms of the page)
   - a default owner and campaign
5. Test with Meta's *Lead Ads Testing Tool*. The lead appears in Leads, and the delivery appears under Marketing → Webhook logs.

What happens on each delivery:
1. Signature check.
2. Idempotent event registration.
3. Graph API fetch of the lead's `field_data`.
4. Field mapping (name, email, phone, company, job title, city; other answers go into the lead description).
5. Duplicate detection.
6. Owner notification.

Failures (bad token, Graph API errors) are stored on the event with the error message.

## Website forms

**Marketing → Web forms → New form.**
- Set allowed origins (for example `https://www.yourdomain.com`). An empty list accepts any origin.
- Copy the endpoint or embed snippet ([06-API-DOCUMENTATION.md](06-API-DOCUMENTATION.md)).
- Requires `SUPABASE_SERVICE_ROLE_KEY` on the server.

## WhatsApp

The WhatsApp buttons open `https://wa.me/<number>?text=…` in WhatsApp Web or the app. **This is not a WhatsApp Business API integration.** Messages are not sent or logged automatically.
