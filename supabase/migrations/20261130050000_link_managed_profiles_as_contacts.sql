-- Profiles managed by an owner are also owner contacts, so they become
-- immediately available in shared expenses and financial plans.
insert into public.financial_contacts (
  owner_user_id,
  linked_profile_id,
  name,
  email
)
select
  managed.owner_id,
  managed.profile_id,
  profile.display_name,
  profile.email
from public.managed_profiles managed
join public.profiles profile on profile.id = managed.profile_id
where not exists (
  select 1
  from public.financial_contacts contact
  where contact.owner_user_id = managed.owner_id
    and contact.linked_profile_id = managed.profile_id
)
on conflict do nothing;
