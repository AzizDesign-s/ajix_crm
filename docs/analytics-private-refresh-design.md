# Private analytics refresh

The schedule preview calculates the next UTC refresh and its prior complete day or week. It does not retain input, store a schedule, or execute anything. Fixed-date reports are unchanged.

Before enabling recurring execution, add an owner-scoped table separate from fixed-date saved reports. Use explicit enable/disable, fixed cadence choices, the existing allowlisted currency and metric identifiers, and unique (schedule, scheduled UTC time) run keys. Default to disabled and cap scheduled definitions per owner.

Do not grant the scheduler impersonation or use stored user JWTs. A narrow internal SQL routine must recheck the owner's active platform access, role permission, and a separately designed recurring execution authorization compatible with MFA at each run. Permission loss must skip the run. Expose results and per-run status only to the owner through the existing Analytics guard and never via unauthenticated links. Delivery is out of scope.
