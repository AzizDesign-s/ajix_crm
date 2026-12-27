# Lead source report and dashboard privacy

Migration: 20260101012440_workspace_lead_source_report_scope.sql.

## Reproduced issue

On a distinct synthetic rollback clone of the combined 262-migration checkpoint, an actual organization owner saved a hidden Lead source_id field rule for a scoped employee. The employee's direct raw Lead SELECT returned zero rows, and the existing field-visibility helper returned false. Nevertheless, lead_sources returned the synthetic source label/count, source_id-filtered leads_by_status and conversion both returned the exact matching count, and crm_dashboard exposed the same source grouping. No hosted or real customer records were involved.

## Correction

The existing public report wrapper now rejects the source-group report and the two reports that actually apply a caller-supplied source_id filter whenever source_id, source, source_key or source_name is hidden. It preserves existing quotation-pricing and loss-reason gates. Independent unfiltered status/conversion and unrelated reports continue to use their existing permission and row-scope checks. The existing database dashboard projection removes the lead_sources array for the restricted role; the UI excludes that widget rather than presenting a false zero. Authorized read-only source roles retain the exact grouping and record scope.

The Report page, CSV endpoint, report selection and saved-report controls use the same field aliases. Source filter choices are fetched and rendered only for authorized status/conversion reports, where the backend actually applies them. A stale restricted source URL does not execute or export report data and offers a translated clear-filter action. Other report filters and historical saved definitions are preserved.

## Evidence

- Dedicated rollback integration: five cases covering hidden source aliases and read-only access, raw-row denial, source labels/predicates, independent counts, dashboard group suppression and foreign workspace denial.
- Existing report field and mocked HTTP CSV tests: nine pass; rejected exports do not query or audit a file, authorized sources continue to export through the existing audit path.
- Scoped formatting/lint pass. Signed-in browser and hosted acceptance are not proven by this isolated check.
