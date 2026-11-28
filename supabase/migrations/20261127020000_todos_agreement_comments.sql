-- Bababoi: to-dos grow up, requests go away
--
-- What changes:
--   * Requests are removed. The to-do list now does that job.
--   * A to-do gains an optional due date (exact, or roughly "that week" / "that month") and a
--     longer description. The separate link field is folded into the description.
--   * Finishing a to-do takes both people: one says it is done, the other agrees. Once both
--     have, it is finished for good ("done" cannot be taken back; its words can still be
--     edited, and it can still be removed) and filed in the journal under that day.
--   * Either person can comment on a to-do.
--
-- A to-do is in one of three states:
--   open         marked_done_at is null,     finished_at is null
--   marked done  marked_done_at is not null, finished_at is null   (waiting for the other person)
--   finished     finished_at is not null,    journal_date says which day it is filed under

-- ---------------------------------------------------------------------------
-- Requests: removed
-- ---------------------------------------------------------------------------

-- The app never had a screen that wrote requests, so the table should be empty. If it is not,
-- stop before anything is changed rather than throw someone's requests away without a word.
do $$
begin
  if to_regclass('public.requests') is not null then
    if exists (select 1 from public.requests) then
      raise exception 'public.requests still holds rows. Nothing has been changed: decide what to do with them, then apply this again.';
    end if;
  end if;
end;
$$;

drop function if exists public.set_request_status(uuid, text);
-- Dropping the table also drops its triggers and access rules, and stops its live updates.
drop table if exists public.requests;
drop function if exists private.address_request();

-- ---------------------------------------------------------------------------
-- To-dos: description, due date, and "both of us agree it is done"
-- ---------------------------------------------------------------------------

-- The old "one tick and it is done" bookkeeping goes; set_todo_done (below) replaces it.
drop trigger if exists todos_stamp_done on public.todos;
drop function if exists private.stamp_todo_done();

-- While existing rows are reshaped, do not stamp them as "just edited".
alter table public.todos disable trigger todos_stamp_update;

-- notes -> description, with more room.
alter table public.todos rename column notes to description;
alter table public.todos drop constraint if exists todos_notes_check;
alter table public.todos add constraint todos_description_length check (char_length(description) <= 4000);

-- Links now live in the description. Keep any that were saved, on a line of their own at the
-- end. If the two together would be too long, it is the old note that is cut short, never the
-- link (a link missing its last characters no longer works).
update public.todos
set description = case
      when description = '' then url
      else left(description, 4000 - char_length(url) - 1) || E'\n' || url
    end
where url is not null;
alter table public.todos drop column url;

-- A due date can be exact or rough. due_date is always a real date (for sorting);
-- due_precision says how to read it: that day, sometime that week, sometime that month.
alter table public.todos add column due_date date;
alter table public.todos add column due_precision text not null default 'none'
  constraint todos_due_precision_known check (due_precision in ('none', 'day', 'week', 'month'));
alter table public.todos add constraint todos_due_date_matches_precision
  check ((due_precision = 'none') = (due_date is null));

-- Who said it is done first, who agreed, and when it was finished.
alter table public.todos rename column done_by to marked_done_by;
alter table public.todos rename column done_at to marked_done_at;
alter table public.todos add column agreed_by uuid references public.profiles (id) on delete set null;
alter table public.todos add column finished_at timestamptz;
-- The calendar day a finished to-do is filed under in the journal.
alter table public.todos add column journal_date date;

-- To-dos ticked off under the old rules count as finished, on the day they were ticked.
update public.todos
set marked_done_at = coalesce(marked_done_at, updated_at),
    finished_at    = coalesce(marked_done_at, updated_at),
    journal_date   = (coalesce(marked_done_at, updated_at) at time zone 'utc')::date
where is_done;

update public.todos
set marked_done_at = null,
    marked_done_by = null
where not is_done;

-- is_done becomes is_finished, worked out by the database so it can never disagree with finished_at.
drop index if exists public.todos_by_space;
alter table public.todos drop column is_done;
alter table public.todos add column is_finished boolean generated always as (finished_at is not null) stored;

alter table public.todos add constraint todos_finished_has_journal_date
  check ((finished_at is null) = (journal_date is null));

-- Lets comments point at "this to-do, in this space" (see todo_comments).
alter table public.todos add constraint todos_id_couple_unique unique (id, couple_id);

create index todos_by_space on public.todos (couple_id, is_finished, created_at desc);
create index todos_by_journal_date on public.todos (couple_id, journal_date) where journal_date is not null;

alter table public.todos enable trigger todos_stamp_update;

-- Say whether a to-do is done. It takes both people.
--
--   p_done = true    The first person to say so marks it done. When the other person also says
--                    so, it is finished: filed in the journal, and "done" cannot be taken back.
--                    (In a space with only one member there is nobody to agree, so one tick
--                    finishes it.) Saying so twice yourself changes nothing.
--   p_done = false   Takes back your own tick, or turns down your partner's. The to-do is open again.
--
-- p_journal_date is the caller's own calendar day. The database only knows the time in UTC,
-- which is already "tomorrow" during an evening in the Americas, so the app says what day it is
-- where the person is. A date more than one day away from the database's own is ignored.
create or replace function public.set_todo_done(p_todo_id uuid, p_done boolean, p_journal_date date default null)
returns public.todos
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller       uuid := (select auth.uid());
  todo         public.todos;
  utc_today    date := (clock_timestamp() at time zone 'utc')::date;
  has_partner  boolean;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into todo from public.todos where id = p_todo_id for update;

  if not found or not private.is_couple_member(todo.couple_id) then
    raise exception 'That to-do could not be found.';
  end if;

  if todo.finished_at is not null then
    if coalesce(p_done, false) then
      return todo;
    end if;
    raise exception 'This to-do is already finished.';
  end if;

  -- Not done: take back your own tick, or turn down your partner's.
  if not coalesce(p_done, false) then
    update public.todos
    set marked_done_by = null,
        marked_done_at = null
    where id = todo.id
    returning * into todo;
    return todo;
  end if;

  -- You already said so: still waiting for the other person.
  if todo.marked_done_at is not null and todo.marked_done_by is not distinct from caller then
    return todo;
  end if;

  select exists (
    select 1 from public.couple_members m
    where m.couple_id = todo.couple_id and m.user_id <> caller
  ) into has_partner;

  -- First tick: mark it done and wait for the other person.
  if todo.marked_done_at is null and has_partner then
    update public.todos
    set marked_done_by = caller,
        marked_done_at = clock_timestamp()
    where id = todo.id
    returning * into todo;
    return todo;
  end if;

  -- Second tick (or the only member's tick): finished, and filed in the journal.
  update public.todos
  set marked_done_by = case when todo.marked_done_at is null then caller else marked_done_by end,
      marked_done_at = coalesce(marked_done_at, clock_timestamp()),
      agreed_by      = case when todo.marked_done_at is null then null else caller end,
      finished_at    = clock_timestamp(),
      journal_date   = case
                         when p_journal_date between utc_today - 1 and utc_today + 1 then p_journal_date
                         else utc_today
                       end
  where id = todo.id
  returning * into todo;

  return todo;
end;
$$;

-- The app may write a to-do's words and due date. Marking it done goes through set_todo_done.
revoke all on public.todos from anon, authenticated;
grant select on public.todos to authenticated;
grant insert (title, description, due_date, due_precision),
      update (title, description, due_date, due_precision),
      delete
  on public.todos to authenticated;

revoke execute on function public.set_todo_done(uuid, boolean, date) from public, anon;
grant  execute on function public.set_todo_done(uuid, boolean, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Comments on a to-do
-- ---------------------------------------------------------------------------

create table public.todo_comments (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null default private.my_couple_id(),
  todo_id     uuid not null,
  body        text not null check (char_length(body) between 1 and 2000),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  -- A comment belongs to a to-do in the same space, and goes when the to-do goes.
  foreign key (todo_id, couple_id) references public.todos (id, couple_id) on delete cascade
);

create index todo_comments_by_todo on public.todo_comments (todo_id, created_at);

create trigger todo_comments_stamp_insert before insert on public.todo_comments
  for each row execute function private.stamp_created();

revoke all on public.todo_comments from anon, authenticated;
grant select on public.todo_comments to authenticated;
grant insert (todo_id, body), update (body), delete on public.todo_comments to authenticated;

alter table public.todo_comments enable row level security;

-- Either member reads and adds; only the author edits or removes.
create policy "Members read to-do comments"   on public.todo_comments for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add to-do comments"    on public.todo_comments for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Authors edit to-do comments"   on public.todo_comments for update to authenticated using (created_by = (select auth.uid()) and private.is_couple_member(couple_id)) with check (created_by = (select auth.uid()) and private.is_couple_member(couple_id));
create policy "Authors remove to-do comments" on public.todo_comments for delete to authenticated using (created_by = (select auth.uid()) and private.is_couple_member(couple_id));

-- ---------------------------------------------------------------------------
-- Live sync
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'todo_comments'
     ) then
    alter publication supabase_realtime add table public.todo_comments;
  end if;
end;
$$;
