# Legacy forecast field and report-scope privacy

Migration: 20260101012500_workspace_forecast_field_scope.sql.

## Reproduced authorization findings

A distinct synthetic clone of the combined 268-migration checkpoint was used for rollback-only checks. An organization owner saved real role field rules through the existing authenticated policy API. With expected_close_date hidden, the restricted user's raw Deal read returned zero rows, yet the classic forecast returned a private synthetic closing month and amount. The horizon forecast disclosed whether the synthetic deals fell within 30 or 60 days. With currency hidden the horizon still returned its currency and amount, and with status hidden both forecasts exposed their open-only aggregate. No hosted or actual customer values were accessed.

A separate observed scope discrepancy affected the original horizon forecast: an employee with reports.read Own but deals.read All received the sum of their own and a peer deal. The classic report already used the intersection of report and Deal record permissions. The currency forecast used Deal scope alone.

## Narrow fix

Both existing legacy forecast entry points now deny forecast data if Deal value, probability, currency, expected_close_date or status is hidden. The current classic report wrapper retains its prior quotation pricing, loss-reason and Lead source privacy rules. The horizon RPC retains its validated date horizon and original per-currency aggregation, but uses the same trusted report-and-Deal row-scope intersection as other reports. No new permission, scope, provider, role, or financial calculation is introduced. The shared field visibility model also prevents hidden forecast group/CSV requests and unavailable forecast links from appearing as permitted.

Individual, team, department and organization target comparisons retain their existing separate stricter field and scope gates. This slice does not claim other status-derived reports or arbitrary filters have been universally audited. Signed-in browser/hosted acceptance is not established by the disposable tests.
