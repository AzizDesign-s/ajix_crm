# AJIX CRM v1.0.0

AJIX CRM is a multi-tenant SaaS CRM by AJIX Technologies.

- **Customer CRM workspace** (`/app`): leads, contacts, companies, deals and pipeline, products, quotations with approval and bilingual PDFs, activities and calendar, communication, reports, marketing lead capture (web forms, Meta Lead Ads), workflow automation, and custom fields.
- **Super Admin portal** (`/admin`): organizations, versioned packages, subscriptions, module entitlements, manual billing, support desk with customer-approved access, analytics, audit, and more.

Built with Next.js 16, TypeScript, Tailwind CSS v4, Supabase (PostgreSQL + RLS, Auth, Storage) and Resend. English and Arabic (RTL), light and dark themes.

## Quick start

```bash
npm ci
cp .env.example .env.local      # fill in Supabase values
npm run env:check
npm run db:migrate              # needs DATABASE_URL
npm run bootstrap:super-admin -- --email you@company.com
npm run dev                     # http://localhost:3000
```

Windows users: follow **[docs/13-INSTALLATION-GUIDE.md](docs/13-INSTALLATION-GUIDE.md)** step by step. It uses `npm.cmd` and needs no Docker.

## Scripts

| Script | Purpose |
| --- | --- |
| `dev`, `build`, `start` | Next.js |
| `typecheck`, `lint`, `format`, `format:check` | Code quality |
| `test` / `test:unit`, `test:integration`, `test:e2e` | Vitest unit, Vitest on PostgreSQL, Playwright |
| `db:migrate` | Apply `supabase/migrations` (tracked, idempotent) |
| `db:seed` | Fictional demo data, development only (refuses production) |
| `db:types` | Generate Supabase TypeScript types (optional) |
| `db:reset-test` | Recreate the local test database (`DATABASE_URL` = server URL) |
| `bootstrap:super-admin` | Create or promote the first Super Admin (no fixed password) |
| `env:check` | Validate environment variables without printing secrets |
| `jobs:run` | Trigger scheduled maintenance once |

## Documentation

| | |
| --- | --- |
| Product | [Overview](docs/01-PRODUCT-OVERVIEW.md) · [Requirements](docs/02-PRODUCT-REQUIREMENTS.md) · [Information architecture](docs/03-INFORMATION-ARCHITECTURE.md) · [Workflows](docs/09-BUSINESS-WORKFLOWS.md) |
| Engineering | [Architecture](docs/04-TECHNICAL-ARCHITECTURE.md) · [Database](docs/05-DATABASE-SCHEMA.md) · [API](docs/06-API-DOCUMENTATION.md) · [Roles](docs/07-ROLES-AND-PERMISSIONS.md) · [Subscriptions](docs/08-SUBSCRIPTION-AND-MODULES.md) · [ADRs](docs/21-ARCHITECTURAL-DECISIONS.md) |
| Design | [Design system](docs/10-DESIGN-SYSTEM.md) · [Components](docs/11-COMPONENT-LIBRARY.md) |
| Operations | [Security](docs/12-SECURITY.md) · [Install](docs/13-INSTALLATION-GUIDE.md) · [Supabase](docs/14-SUPABASE-SETUP.md) · [Integrations](docs/15-INTEGRATION-SETUP.md) · [Deploy](docs/16-DEPLOYMENT-GUIDE.md) · [Troubleshooting](docs/19-TROUBLESHOOTING.md) |
| Quality | [Testing](docs/17-TESTING-GUIDE.md) · [QA report](docs/18-QA-REPORT.md) · [Feature completion](docs/20-FEATURE-COMPLETION-REPORT.md) · [Production readiness](docs/22-PRODUCTION-READINESS.md) · [Progress](docs/23-DEVELOPMENT-PROGRESS.md) |

## Not included (by design)

- payment gateway
- inbound email sync
- WhatsApp Business API (WhatsApp buttons are `wa.me` links)
- AI chatbot
- compliance certification

© AJIX Technologies.
