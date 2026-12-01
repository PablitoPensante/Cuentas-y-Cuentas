-- Link profiles created before owner-managed registration existed. This is
-- intentionally limited to installations with exactly one owner.
insert into public.managed_profiles (owner_id, profile_id)
select owner_profile.id, member_profile.id
from public.profiles owner_profile
cross join public.profiles member_profile
where owner_profile.role = 'owner'
  and member_profile.role = 'member'
  and (select count(*) from public.profiles where role = 'owner') = 1
on conflict (owner_id, profile_id) do nothing;
