-- An isolated singleton: organization branding remains in its existing tenant-scoped storage.
create table if not exists public.platform_branding (
  singleton boolean primary key default true check (singleton),
  primary_hex text check (primary_hex ~ '^#[0-9A-Fa-f]{6}$'),
  accent_hex text check (accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  logo_webp text check (length(logo_webp) <= 174764 and logo_webp ~ '^UklGR[A-Za-z0-9+/]*={0,2}$'),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.platform_branding enable row level security;
revoke all on table public.platform_branding from public, anon, authenticated;
grant select (singleton, primary_hex, accent_hex, logo_webp) on public.platform_branding to authenticated;

drop policy if exists platform_branding_read on public.platform_branding;
create policy platform_branding_read on public.platform_branding for select to authenticated
  using (private.is_platform_user());

create or replace function public.set_platform_branding(
  p_primary text, p_accent text, p_logo_mode text, p_logo_webp text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  logo_bytes bytea;
begin
  if not private.has_platform_permission('settings.manage') then
    raise exception 'You do not have permission to change platform branding.' using errcode = '42501';
  end if;
  if (p_primary is not null and p_primary !~ '^#[0-9A-Fa-f]{6}$')
    or (p_accent is not null and p_accent !~ '^#[0-9A-Fa-f]{6}$')
    or p_logo_mode is null or p_logo_mode not in ('keep', 'remove', 'replace') then
    raise exception 'Choose a valid color or logo option.';
  end if;
  if p_logo_mode = 'replace' then
    if p_logo_webp is null or length(p_logo_webp) > 174764 or p_logo_webp !~ '^UklGR[A-Za-z0-9+/]*={0,2}$' then
      raise exception 'Choose a supported logo image.';
    end if;
    begin
      logo_bytes := decode(p_logo_webp, 'base64');
    exception when data_exception then
      raise exception 'Choose a supported logo image.';
    end;
    if length(logo_bytes) < 16 or length(logo_bytes) > 131072
      or substring(logo_bytes from 1 for 4) <> decode('52494646', 'hex')
      or substring(logo_bytes from 9 for 4) <> decode('57454250', 'hex') then
      raise exception 'Choose a supported logo image.';
    end if;
  elsif p_logo_webp is not null then
    raise exception 'Choose a valid logo option.';
  end if;

  insert into public.platform_branding as b (singleton, primary_hex, accent_hex, logo_webp, updated_by)
  values (true, lower(p_primary), lower(p_accent), case when p_logo_mode = 'replace' then p_logo_webp end, auth.uid())
  on conflict (singleton) do update set
    primary_hex = excluded.primary_hex,
    accent_hex = excluded.accent_hex,
    logo_webp = case when p_logo_mode = 'keep' then b.logo_webp else excluded.logo_webp end,
    updated_at = now(),
    updated_by = excluded.updated_by;
end;
$$;
revoke all on function public.set_platform_branding(text,text,text,text) from public, anon, authenticated;
grant execute on function public.set_platform_branding(text,text,text,text) to authenticated;
