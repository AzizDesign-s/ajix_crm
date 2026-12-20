# Analytics custom date range

Open Platform Analytics, select a revenue currency, then choose **Custom date range**. The report takes inclusive start and through dates in UTC and supports up to 366 days. The comparison uses the immediately preceding span with the same number of days.

- Invoiced: invoice totals dated in the range, excluding draft and void invoices.
- Collected: recorded payments dated in the range, excluding payments attached to void invoices.
- New organizations: platform-wide organization creation count, independent of currency.
- Currency: one original invoice currency for both periods, with no conversion or fallback.
- CSV: the same two rows and measures, served privately with no caching after authorization.

Deployment requires migration 20260101010080. For database QA, confirm same-day and multi-day periods, excluded statuses, two currencies, and denied access for a user without Analytics permission. Source-level tests cover date validation; they do not exercise the live database.
