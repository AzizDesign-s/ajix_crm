# 01 — Product Overview

AJIX CRM is a multi-tenant, subscription-based CRM operated by AJIX Technologies. One deployment serves many customer organizations. Each organization sees only its own data. AJIX staff manage customers from a separate Super Admin portal.

## Two portals

| Portal | URL | Who uses it |
| --- | --- | --- |
| Customer CRM workspace | `/{locale}/app` | Employees of a customer organization |
| Super Admin portal | `/{locale}/admin` | AJIX platform staff (MFA required) |

`{locale}` is `en` (English, left-to-right) or `ar` (Arabic, right-to-left). Light and dark themes follow the operating system and can be switched from the top bar.

## Customer workspace modules (18)

| Group | Modules |
| --- | --- |
| System (always on) | Dashboard, Team Management, Roles & Permissions, Organization Settings |
| Base | Leads, Contacts, Companies, Deals, Sales Pipeline, Products & Services, Quotations, Activities & Tasks, Calendar, Communication, Reports |
| Optional | Marketing & Lead Capture, Workflow Automation, Advanced Customization |

A module is usable only when the organization is entitled to it (through its package version or a Super Admin override) and an organization administrator has activated it. The database enforces this as well as the user interface.

## Super Admin portal (14 areas)

Dashboard, Organizations (list, provisioning wizard, detail), Subscriptions, Packages (versioned), Modules registry, Billing (manual invoices, payments, credits, PDF), Platform Users, Platform Roles (read-only), Support Desk (tickets and support-access grants), Analytics (with CSV export), Integrations (webhook log, background jobs), Announcements, Audit Log, Platform Settings and feature flags.

## What the product deliberately does not do

- No payment gateway. Billing is manual invoicing with recorded payments.
- No inbound email sync. Email history shows only messages sent from AJIX CRM.
- WhatsApp is a `wa.me` link that opens WhatsApp. It is not a WhatsApp Business API integration.
- No AI chatbot.
- No regulatory certification is claimed.

## Technology

Next.js 16 (App Router, TypeScript strict), Tailwind CSS v4, Supabase (PostgreSQL with row-level security, Auth, Storage), Resend for email, and @react-pdf/renderer for PDFs. See [04-TECHNICAL-ARCHITECTURE.md](04-TECHNICAL-ARCHITECTURE.md).
