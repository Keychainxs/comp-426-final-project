-- Table privileges and triggers that back up the RLS policies in
-- `server/db/schema.ts`. Run by `npm run db:push` AFTER `drizzle-kit push`.
--
-- RLS decides which ROWS a user can touch. The grants below decide which
-- OPERATIONS and COLUMNS the `authenticated` role can use at all, and the
-- triggers cover rules that depend on who is making a change.
-- Signed-out users (`anon`) get nothing.

revoke all on table
  public.profiles,
  public.households,
  public.household_members,
  public.chores,
  public.chore_assignments,
  public.swap_requests
from public, anon, authenticated;

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.chores enable row level security;
alter table public.chore_assignments enable row level security;
alter table public.swap_requests enable row level security;

revoke all on all sequences in schema public from anon;

grant select on table
  public.profiles,
  public.households,
  public.household_members,
  public.chores,
  public.chore_assignments,
  public.swap_requests
to authenticated;

-- Admins rename a household or rotate its invite code.
grant update (name, invite_code) on public.households to authenticated;

-- Members change their own away status. Nothing else, so not their role.
grant update (is_away) on public.household_members to authenticated;
-- Admins remove members.
grant delete on public.household_members to authenticated;

-- Chore identity, household and scheduler state are immutable for API users.
grant insert (household_id, name, description, recurrence, next_due_date, point_value, status, rotation_order)
  on public.chores to authenticated;
grant delete on public.chores to authenticated;
grant update (name, description, recurrence, next_due_date, point_value, status, rotation_order)
  on public.chores to authenticated;

-- Admins configure assignments. Members can complete their own.
grant insert, update, delete on public.chore_assignments to authenticated;

-- Members request swaps (the insert policy requires status = 'pending').
-- Recipients can only change `status`. Insert is granted on the whole table
-- because Drizzle lists every column, including defaulted ones, in inserts.
revoke insert on public.swap_requests from authenticated;
grant insert on public.swap_requests to authenticated;
grant update (status) on public.swap_requests to authenticated;

grant usage on sequence
  public.chores_id_seq,
  public.chore_assignments_id_seq,
  public.swap_requests_id_seq
to authenticated;

-- RLS checks household access. Only an admin can change a stored rotation.
create or replace function public.chores_guard_rotation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
    and new.rotation_order is distinct from old.rotation_order
    and not public.is_household_admin(old.household_id)
  then
    raise exception 'Only household admins can change a rotation.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists chores_guard_rotation on public.chores;
create trigger chores_guard_rotation before update of rotation_order on public.chores
for each row execute function public.chores_guard_rotation();

alter policy swap_requests_select_participants on public.swap_requests using (
  (select auth.uid()::text) in (requester_id, recipient_id)
  and public.assignment_household(requester_assignment_id) is not null
);

alter policy swap_requests_respond_recipient on public.swap_requests
using (
  recipient_id = (select auth.uid()::text) and status = 'pending'
  and public.assignment_household(requester_assignment_id) is not null
)
with check (
  recipient_id = (select auth.uid()::text) and status in ('accepted', 'declined')
  and public.assignment_household(requester_assignment_id) is not null
);

-- Drizzle does not push changed policy expressions. Upgrade the deployed
-- policies in the same transaction as the column grants and rotation guard.
alter policy chores_insert_admins on public.chores with check (
  public.is_household_admin(household_id) and last_assigned_to is null
  and rotation_order <@ array(select m.user_id from public.household_members m
                              where m.household_id = chores.household_id)
);
alter policy chores_update_admins on public.chores
  using (public.is_household_admin(household_id))
  with check (
    public.is_household_admin(household_id)
    and rotation_order <@ array(select m.user_id from public.household_members m
                                where m.household_id = chores.household_id)
  );

-- Non-admins may only flip `completed` on an assignment. Admins can also
-- reassign or reschedule. Only checked for the API roles: trusted server code
-- and the swap trigger below run as the table owner.
create or replace function public.chore_assignments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if current_user in ('authenticated', 'anon') and new.away_assignee_id is not null then
      raise exception 'Only the away toggle can create a temporary handoff.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if current_user in ('authenticated', 'anon')
    and new.away_assignee_id is distinct from old.away_assignee_id
  then
    raise exception 'Only the away toggle can change a temporary handoff.'
      using errcode = '42501';
  end if;

  if current_user in ('authenticated', 'anon')
    and (new.id, new.chore_id, new.assigned_to, new.due_date, new.cycle_date)
      is distinct from (old.id, old.chore_id, old.assigned_to, old.due_date, old.cycle_date)
    and not public.is_household_admin(public.assignment_household(old.id))
  then
    raise exception 'Only household admins can reassign or reschedule chores.'
      using errcode = '42501';
  end if;

  if new.completed or (
    current_user in ('authenticated', 'anon')
    and new.assigned_to is distinct from old.assigned_to
  ) then
    new.away_assignee_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists chore_assignments_guard on public.chore_assignments;
create trigger chore_assignments_guard
before insert or update on public.chore_assignments
for each row execute function public.chore_assignments_guard();

-- A former member cannot reclaim an old handoff if they join again.
create or replace function public.clear_departing_member_handoffs()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.chore_assignments a
  set away_assignee_id = null
  from public.chores c
  where a.chore_id = c.id and c.household_id = old.household_id
    and a.away_assignee_id = old.user_id;
  return null;
end;
$$;

revoke all on function public.clear_departing_member_handoffs() from public, anon, authenticated;

drop trigger if exists clear_departing_member_handoffs on public.household_members;
create trigger clear_departing_member_handoffs
after delete on public.household_members
for each row execute function public.clear_departing_member_handoffs();

-- When a recipient accepts a swap, exchange the two assignments. If either
-- one was reassigned or completed since the request, reject the acceptance.
-- Other pending swaps that involve either assignment are declined, since they
-- are now out of date.
create or replace function public.swap_requests_apply()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  moved integer;
begin
  if new.status = 'accepted' and old.status = 'pending' then
    update public.chore_assignments a
    set assigned_to = case
      when a.id = new.requester_assignment_id then new.recipient_id
      else new.requester_id
    end,
    away_assignee_id = null
    where not a.completed
      and (
        (a.id = new.requester_assignment_id and a.assigned_to = new.requester_id)
        or (a.id = new.recipient_assignment_id and a.assigned_to = new.recipient_id)
      );

    get diagnostics moved = row_count;
    if moved <> 2 then
      raise exception 'This swap is out of date: one of the chores was reassigned or completed.'
        using errcode = 'P0001';
    end if;

    update public.swap_requests s
    set status = 'declined'
    where s.id <> new.id
      and s.status = 'pending'
      and (
        s.requester_assignment_id in (new.requester_assignment_id, new.recipient_assignment_id)
        or s.recipient_assignment_id in (new.requester_assignment_id, new.recipient_assignment_id)
      );
  end if;
  return null;
end;
$$;

revoke all on function public.swap_requests_apply() from public, anon, authenticated;

drop trigger if exists swap_requests_apply on public.swap_requests;
create trigger swap_requests_apply
after update of status on public.swap_requests
for each row execute function public.swap_requests_apply();
