-- Lite and Billing identify proposed classes, not supported runtime access.
-- Store no non-Full customer grant or invitation until their authorization
-- matrix covers database APIs, RPCs, storage, notifications and support.
-- Validate existing rows: an unexpected unsafe grant aborts rollout.
alter table public.organization_memberships
  add constraint organization_memberships_supported_license check (license_key = 'full');
alter table public.invitations
  add constraint invitations_supported_license check (license_key = 'full');

comment on constraint organization_memberships_supported_license on public.organization_memberships
  is 'Only Full is authorized for activation and storage until the restricted license paths are implemented.';
comment on constraint invitations_supported_license on public.invitations
  is 'Only Full can be reserved or accepted until the restricted license paths are implemented.';

