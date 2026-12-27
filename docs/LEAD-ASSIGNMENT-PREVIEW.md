# Lead assignment preview and confirmation

Open an eligible lead and choose **Preview lead assignment**. The preview proposes one other eligible member below the entered workload ceiling, using the lowest open workload and a stable tie-breaker. It only considers records available to the requester and returns no private counts. The ceiling applies to this proposal only; it does not impose a global workload policy on unrelated assignments.

Only an active Full workspace Super Admin with all-leads read and current write/assign authorization can explicitly confirm. Others still receive only the advisory name when their preview permissions allow it. Confirmation locks the lead and a durable generation row for that workspace, rechecks permissions, source owner, candidate membership/read grant, the recommendation and its capacity, and records the ownership change and audit together. If a concurrent edit changes the workload, the lead, or the recommendation, the user must preview again; a replay cannot reassign twice. Ordinary assignments and record changes in another workspace do not invalidate this workspace’s previews.

Lead creates, deletes and workload-changing updates, plus qualifying status category changes, increment the workspace generation. The confirmation takes locks without waiting and returns a stale response under contention. A normal guarded ownership change can produce the same internal activity events as an ordinary manual assignment; this screen does not run a worker or send a message itself.

Workspace administrators can also choose **Round robin**, for the whole workspace or within one active team or department. Each choice keeps its own rotation, which moves only when an assignment is confirmed. A team or department only narrows the eligible members; it grants no record access. A suggestion prepared for one pool cannot be confirmed for another, and archiving the unit makes it stale.

There is no automatic routing or externally scheduled action. Automated assignment would require a separate approved persistent capacity policy, explicit rule activation, scoped pool and rollback/concurrency coverage.
