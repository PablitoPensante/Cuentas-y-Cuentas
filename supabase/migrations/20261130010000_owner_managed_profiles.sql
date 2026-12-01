create table if not exists public.managed_profiles (
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, profile_id),
  check (owner_id <> profile_id)
);

alter table public.managed_profiles enable row level security;

drop policy if exists "owners read managed profiles" on public.managed_profiles;
create policy "owners read managed profiles"
  on public.managed_profiles
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    and (select public.is_owner())
  );

revoke all on public.managed_profiles from public, anon;
grant select on public.managed_profiles to authenticated;

drop policy if exists "owners read profiles they manage" on public.profiles;
create policy "owners read profiles they manage"
  on public.profiles
  for select to authenticated
  using (
    exists (
      select 1
      from public.managed_profiles managed
      where managed.owner_id = (select auth.uid())
        and managed.profile_id = profiles.id
    )
  );

