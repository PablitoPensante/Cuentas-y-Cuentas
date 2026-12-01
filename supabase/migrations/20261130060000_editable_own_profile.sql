-- Let every user edit their own personal information (name and phone).
-- Role and email stay read-only from the client: email changes go through
-- Supabase Auth (with confirmation) and are synced back by a trigger.

alter table public.profiles
  add column if not exists phone text;

alter table public.profiles
  drop constraint if exists profiles_display_name_length,
  drop constraint if exists profiles_phone_format;

alter table public.profiles
  add constraint profiles_display_name_length
    check (char_length(btrim(display_name)) between 1 and 80) not valid,
  add constraint profiles_phone_format
    check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$') not valid;

drop policy if exists "users update own profile" on public.profiles;
create policy "users update own profile"
  on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

revoke update on public.profiles from authenticated;
grant update (display_name, phone) on public.profiles to authenticated;

create or replace function public.sync_profile_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
     set email = coalesce(new.email, '')
   where id = new.id;
  return new;
end;
$$;

revoke all on function public.sync_profile_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.sync_profile_email();
