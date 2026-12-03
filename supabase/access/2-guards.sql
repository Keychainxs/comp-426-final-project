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
from anon, authenticated;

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

-- Admins configure chores and assignments. Members complete their own
-- assignments (`chore_assignments_guard` limits them to `completed`).
grant insert, update, delete on public.chores to authenticated;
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

-- Non-admins may only flip `completed` on an assignment. Admins can also
-- reassign or reschedule. Only checked for the API roles: trusted server code
-- and the swap trigger below run as the table owner.
create or replace function public.chore_assignments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
    and (new.id, new.chore_id, new.assigned_to, new.due_date, new.cycle_date)
      is distinct from (old.id, old.chore_id, old.assigned_to, old.due_date, old.cycle_date)
    and not public.is_household_admin(public.assignment_household(old.id))
  then
    raise exception 'Only household admins can reassign or reschedule chores.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists chore_assignments_guard on public.chore_assignments;
create trigger chore_assignments_guard
before update on public.chore_assignments
for each row execute function public.chore_assignments_guard();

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
    end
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
