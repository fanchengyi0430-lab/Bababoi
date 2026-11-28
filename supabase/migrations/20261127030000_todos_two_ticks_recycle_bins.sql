-- Bababoi: two ticks to finish, and a recycle bin for to-dos
--
-- What changes:
--   * Finishing a to-do always takes two people. Each person has their own tick, and only they
--     can switch it on or off. When both ticks are on, the to-do is finished. (Before, a person
--     alone in a space finished things with one tick, and you could turn down your partner's tick.)
--   * To-dos are no longer deleted outright. Removing one puts it in a recycle bin, from which
--     either of you can restore it.
--       - A to-do that is not finished (the to-do page): only the person who added it can remove it.
--       - A finished to-do (the journal): both of you have to ask, the same way finishing works.
--     There are two bins per space, one for each of those. Each keeps its 4 most recently
--     removed to-dos; a fifth pushes the oldest out, and that one is then gone for good.
--
-- Where a to-do is:
--   on the to-do page    finished_at is null,     removed_at is null
--   in the journal       finished_at is not null, removed_at is null
--   in the to-do bin     finished_at is null,     removed_at is not null
--   in the journal bin   finished_at is not null, removed_at is not null
--
-- The two ticks are the columns from the previous migration, read this way:
--   marked_done_by / marked_done_at   the tick that was switched on first
--   agreed_by / finished_at           the second person's tick, which finishes it

-- ---------------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------------

-- In a recycle bin since, and who put it there (for a finished to-do: the second person to ask).
alter table public.todos add column removed_at timestamptz;
alter table public.todos add column removed_by uuid references public.profiles (id) on delete set null;

-- For a finished to-do: who first asked for it to be removed, and when. Empty when nobody has.
alter table public.todos add column removal_asked_by uuid references public.profiles (id) on delete set null;
alter table public.todos add column removal_asked_at timestamptz;

create index todos_in_bin on public.todos (couple_id, is_finished, removed_at desc) where removed_at is not null;

-- ---------------------------------------------------------------------------
-- The app can no longer delete a to-do directly
-- ---------------------------------------------------------------------------

revoke delete on public.todos from authenticated;
drop policy if exists "Members remove to-dos" on public.todos;

-- ---------------------------------------------------------------------------
-- Switch your own tick on or off
-- ---------------------------------------------------------------------------
--
--   p_done = true    Switches your tick on. If the other person's tick is already on, the to-do
--                    is finished: filed in the journal, and "done" cannot be taken back.
--                    Switching your own tick on twice changes nothing: one person can never
--                    finish a to-do alone, however many people are in the space.
--   p_done = false   Switches your tick off. It never touches the other person's tick.
--
-- p_journal_date is the caller's own calendar day (the database only knows the time in UTC).
-- A date more than one day away from the database's own is ignored.
create or replace function public.set_todo_done(p_todo_id uuid, p_done boolean, p_journal_date date default null)
returns public.todos
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller     uuid := (select auth.uid());
  todo       public.todos;
  utc_today  date := (clock_timestamp() at time zone 'utc')::date;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into todo from public.todos where id = p_todo_id for update;

  if not found or not private.is_couple_member(todo.couple_id) then
    raise exception 'That to-do could not be found.';
  end if;

  if todo.removed_at is not null then
    raise exception 'This to-do is in the recycle bin. Restore it first.';
  end if;

  if todo.finished_at is not null then
    if coalesce(p_done, false) then
      return todo;
    end if;
    raise exception 'This to-do is already finished.';
  end if;

  -- Tick off: only your own.
  if not coalesce(p_done, false) then
    if todo.marked_done_at is not null and todo.marked_done_by is not distinct from caller then
      update public.todos
      set marked_done_by = null,
          marked_done_at = null
      where id = todo.id
      returning * into todo;
    end if;
    return todo;
  end if;

  -- Nobody's tick is on yet: yours is the first.
  if todo.marked_done_at is null then
    update public.todos
    set marked_done_by = caller,
        marked_done_at = clock_timestamp()
    where id = todo.id
    returning * into todo;
    return todo;
  end if;

  -- Yours is already on: still waiting for the other person.
  if todo.marked_done_by is not distinct from caller then
    return todo;
  end if;

  -- The other person's tick is on and now yours is too: finished, and filed in the journal.
  update public.todos
  set agreed_by    = caller,
      finished_at  = clock_timestamp(),
      journal_date = case
                       when p_journal_date between utc_today - 1 and utc_today + 1 then p_journal_date
                       else utc_today
                     end
  where id = todo.id
  returning * into todo;

  return todo;
end;
$$;

-- ---------------------------------------------------------------------------
-- The recycle bins
-- ---------------------------------------------------------------------------

-- Keep only the 4 most recently removed to-dos in one of a space's two bins
-- (p_finished = false: the to-do page's bin; true: the journal's). The rest are deleted for good,
-- and their comments go with them.
create or replace function private.trim_todo_bin(p_couple_id uuid, p_finished boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.todos
  where id in (
    select t.id
    from public.todos t
    where t.couple_id = p_couple_id
      and t.removed_at is not null
      and t.is_finished = p_finished
    order by t.removed_at desc, t.id
    offset 4
  )
  -- Checked again on the row itself: a to-do that was restored in the same instant stays.
  and removed_at is not null;
$$;

-- Makes removals in one space take turns. Without it, two removals at the same instant could
-- each count the bin before the other had landed, and leave five in it. The lock is let go by
-- itself when the surrounding change is saved.
create or replace function private.lock_todo_bins(p_couple_id uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('todo-bins:' || p_couple_id::text, 0));
$$;

-- Say whether you want a to-do removed.
--
--   A to-do that is not finished: only the person who added it may remove it. p_remove = true
--   puts it in the to-do bin at once. (p_remove = false does nothing.)
--
--   A finished to-do: both people have to ask. p_remove = true records your request; when the
--   other person has asked too, it goes to the journal bin. p_remove = false takes your own
--   request back. One person asking twice changes nothing.
--
-- Putting a to-do in a bin that already holds 4 deletes the oldest one in that bin for good.
create or replace function public.set_todo_removal(p_todo_id uuid, p_remove boolean)
returns public.todos
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller  uuid := (select auth.uid());
  todo    public.todos;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into todo from public.todos where id = p_todo_id for update;

  if not found or not private.is_couple_member(todo.couple_id) then
    raise exception 'That to-do could not be found.';
  end if;

  -- Already in a bin: nothing to do (restore_todo brings it back).
  if todo.removed_at is not null then
    return todo;
  end if;

  -- Not finished: the person who added it decides alone.
  if todo.finished_at is null then
    if not coalesce(p_remove, false) then
      return todo;
    end if;
    if todo.created_by is not null and todo.created_by <> caller then
      raise exception 'Only the person who added this to-do can remove it.';
    end if;

    perform private.lock_todo_bins(todo.couple_id);
    update public.todos
    set removed_at = clock_timestamp(),
        removed_by = caller
    where id = todo.id
    returning * into todo;

    perform private.trim_todo_bin(todo.couple_id, false);
    return todo;
  end if;

  -- Finished. Taking a request back: only your own.
  if not coalesce(p_remove, false) then
    if todo.removal_asked_at is not null and todo.removal_asked_by is not distinct from caller then
      update public.todos
      set removal_asked_by = null,
          removal_asked_at = null
      where id = todo.id
      returning * into todo;
    end if;
    return todo;
  end if;

  -- Nobody has asked yet: yours is the first request.
  if todo.removal_asked_at is null then
    update public.todos
    set removal_asked_by = caller,
        removal_asked_at = clock_timestamp()
    where id = todo.id
    returning * into todo;
    return todo;
  end if;

  -- You already asked: still waiting for the other person.
  if todo.removal_asked_by is not distinct from caller then
    return todo;
  end if;

  -- The other person asked and now you have too: into the journal's bin.
  perform private.lock_todo_bins(todo.couple_id);
  update public.todos
  set removed_at = clock_timestamp(),
      removed_by = caller
  where id = todo.id
  returning * into todo;

  perform private.trim_todo_bin(todo.couple_id, true);
  return todo;
end;
$$;

-- Take a to-do out of its recycle bin and put it back where it was: the to-do page, or the
-- journal. Either person may. Any removal request on it is cleared.
create or replace function public.restore_todo(p_todo_id uuid)
returns public.todos
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller  uuid := (select auth.uid());
  todo    public.todos;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into todo from public.todos where id = p_todo_id for update;

  if not found or not private.is_couple_member(todo.couple_id) then
    raise exception 'That to-do could not be found.';
  end if;

  if todo.removed_at is null then
    return todo;
  end if;

  update public.todos
  set removed_at       = null,
      removed_by       = null,
      removal_asked_by = null,
      removal_asked_at = null
  where id = todo.id
  returning * into todo;

  return todo;
end;
$$;

revoke execute on function private.trim_todo_bin(uuid, boolean)            from public, anon, authenticated;
revoke execute on function private.lock_todo_bins(uuid)                    from public, anon, authenticated;
revoke execute on function public.set_todo_done(uuid, boolean, date)       from public, anon;
revoke execute on function public.set_todo_removal(uuid, boolean)          from public, anon;
revoke execute on function public.restore_todo(uuid)                       from public, anon;
grant  execute on function public.set_todo_done(uuid, boolean, date)       to authenticated;
grant  execute on function public.set_todo_removal(uuid, boolean)          to authenticated;
grant  execute on function public.restore_todo(uuid)                       to authenticated;
