-- Batch 11: the role editor and the employee directory already support limits on two employee
-- details, but the table refused to store them, so saving such a role always failed.
alter table public.field_permissions drop constraint field_permissions_entity_check;
alter table public.field_permissions add constraint field_permissions_entity_check check (
  entity in ('lead','contact','company','deal','product','quotation')
  or (entity='activity' and field in ('outcome','participants'))
  or (entity='employee' and field in ('employee_code','work_phone')));
