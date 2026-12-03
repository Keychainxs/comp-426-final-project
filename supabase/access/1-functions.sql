-- Helper functions used by the RLS policies and constraints in
-- `server/db/schema.ts`.
--
-- Run by `npm run db:push` BEFORE `drizzle-kit push`, because the policies
-- call these functions. They are written in plpgsql so they can be created
-- before the tables exist.
--
-- They are SECURITY DEFINER so they can read `household_members` without
-- triggering that table's own policies (a policy on a table that queries the
-- same table recurses forever). Each one only answers a yes/no or ID question
-- about the signed-in user, `auth.uid()`, so they leak nothing else.

create or replace function public.is_household_member(hid integer)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return exists (
    select 1 from public.household_members m
    where m.household_id = hid
      and m.user_id = (select auth.uid())::text
  );
end;
$$;

create or replace function public.is_household_admin(hid integer)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return exists (
    select 1 from public.household_members m
    where m.household_id = hid
      and m.user_id = (select auth.uid())::text
      and m.role = 'admin'
  );
end;
$$;

-- True when the signed-in user and `profile_id` belong to a common household.
create or replace function public.shares_household(profile_id text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return exists (
    select 1
    from public.household_members me
    join public.household_members them on them.household_id = me.household_id
    where me.user_id = (select auth.uid())::text
      and them.user_id = profile_id
  );
end;
$$;

-- The household of an assignment visible to the signed-in user.
create or replace function public.assignment_household(aid integer)
returns integer
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return (
    select c.household_id
    from public.chore_assignments a
    join public.chores c on c.id = a.chore_id
    where a.id = aid and public.is_household_member(c.household_id)
  );
end;
$$;

-- Used by the `chores_rotation_order_no_duplicates` check constraint.
create or replace function public.array_has_no_duplicates(items text[])
returns boolean
language sql immutable
set search_path = ''
as $$
  select cardinality(items) = (select count(distinct i) from unnest(items) i)
$$;

revoke all on function public.is_household_member(integer) from public, anon;
revoke all on function public.is_household_admin(integer) from public, anon;
revoke all on function public.shares_household(text) from public, anon;
revoke all on function public.assignment_household(integer) from public, anon;
grant execute on function public.is_household_member(integer) to authenticated;
grant execute on function public.is_household_admin(integer) to authenticated;
grant execute on function public.shares_household(text) to authenticated;
grant execute on function public.assignment_household(integer) to authenticated;
