/** One row of `workspace_activity_rows`. The last three are null where field permissions hide them. */
export type ActivityRow = {
  id: string;
  type: string;
  subject: string;
  status: string;
  priority: string;
  due_at: string | null;
  start_at: string | null;
  owner_id: string;
  lead_id: string | null;
  contact_id: string | null;
  company_id: string | null;
  deal_id: string | null;
  quotation_id: string | null;
  recurrence: string | null;
  recurrence_parent_id: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string | null;
  direction: string | null;
  duration_minutes: number | null;
};
