-- Bababoi milestone 1: the three pillars
--
--   Memories      journal_entries (one per day per space), journal_photos, journal_comments
--   Coordination  todos, requests
--   Projects      projects (with a goal and a progress fraction), project_updates
--   Files         one private storage bucket, "couple-media", foldered by space
--
-- The same rules apply everywhere:
--   * Every row belongs to one space (couple_id) and is visible only to that space's two members.
--   * The app never says which space or which person a new row belongs to. The database fills
--     in couple_id from the caller's membership and stamps created_by / updated_by itself,
--     so neither can be faked.
--   * The app is granted only the columns it is meant to write.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The space the caller belongs to (null if none). Used as the default for every couple_id.
create or replace function private.my_couple_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.couple_id
  from public.couple_members m
  where m.user_id = (select auth.uid());
$$;

-- Text to uuid, or null when the text is not a uuid (instead of raising).
create or replace function private.uuid_or_null(value text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then value::uuid
  end;
$$;

-- The stamps below use clock_timestamp() (the actual moment of the write) rather than now()
-- (the moment the transaction began), so two writes in one transaction still get different times.

-- Stamp who created a row (for tables with only created_by).
create or replace function private.stamp_created()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce((select auth.uid()), new.created_by);
  new.created_at := clock_timestamp();
  return new;
end;
$$;

-- Stamp who created a row, on tables that also track the last editor.
create or replace function private.stamp_created_and_updated()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce((select auth.uid()), new.created_by);
  new.updated_by := new.created_by;
  new.created_at := clock_timestamp();
  new.updated_at := new.created_at;
  return new;
end;
$$;

-- Stamp who last edited a row, and when.
create or replace function private.stamp_updated()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Memories: the journal
-- ---------------------------------------------------------------------------

create table public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null default private.my_couple_id() references public.couples (id) on delete cascade,
  entry_date  date not null,
  -- The one shared note for the day. created_by / updated_by are its authorship marks.
  body        text not null default '' check (char_length(body) <= 20000),
  -- How many times the note's words have been written; 0 while the page is blank. Counted by
  -- the database, and used to notice two people editing the same note at once.
  revision    int not null default 0,
  created_by  uuid references public.profiles (id) on delete set null,
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint one_entry_per_day unique (couple_id, entry_date),
  unique (id, couple_id)
);

-- Stamp a journal entry. "Last edited by" and the revision only move when the words change,
-- so opening a note and saving it untouched does not make you its last editor.
create or replace function private.stamp_journal_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
    new.updated_by := new.created_by;
    new.created_at := clock_timestamp();
    new.updated_at := new.created_at;
    new.revision := case when new.body = '' then 0 else 1 end;
  elsif new.body is distinct from old.body then
    new.updated_by := coalesce((select auth.uid()), new.updated_by);
    new.updated_at := clock_timestamp();
    new.revision := old.revision + 1;
  else
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;
    new.revision := old.revision;
  end if;
  return new;
end;
$$;

create trigger journal_entries_stamp before insert or update on public.journal_entries
  for each row execute function private.stamp_journal_entry();

create table public.journal_photos (
  id            uuid primary key default gen_random_uuid(),
  couple_id     uuid not null default private.my_couple_id(),
  entry_id      uuid not null,
  -- Where the file lives in the "couple-media" bucket. Always inside the space's own folder.
  storage_path  text not null unique,
  caption       text not null default '' check (char_length(caption) <= 500),
  width         int check (width > 0),
  height        int check (height > 0),
  -- When the photo was taken, if the phone recorded it.
  taken_at      timestamptz,
  sort_order    int not null default 0,
  -- Marked as a favourite; the future recap video is built from these.
  is_highlight  boolean not null default false,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  -- The photo's space must be the entry's space.
  foreign key (entry_id, couple_id) references public.journal_entries (id, couple_id) on delete cascade,
  constraint photo_in_own_space_folder check (storage_path like couple_id::text || '/%')
);

create index journal_photos_by_entry on public.journal_photos (entry_id, sort_order, created_at);

create trigger journal_photos_stamp_insert before insert on public.journal_photos
  for each row execute function private.stamp_created();

create table public.journal_comments (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null default private.my_couple_id(),
  entry_id    uuid not null,
  body        text not null check (char_length(body) between 1 and 2000),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  foreign key (entry_id, couple_id) references public.journal_entries (id, couple_id) on delete cascade
);

create index journal_comments_by_entry on public.journal_comments (entry_id, created_at);

create trigger journal_comments_stamp_insert before insert on public.journal_comments
  for each row execute function private.stamp_created();

-- The app never writes journal entries directly. It uses the two functions below, so the
-- "did my partner change this in the meantime?" check can never be skipped.

-- Open the page for a day: returns the day's entry, creating a blank one if there is none yet.
-- Called before adding a photo or a comment to a day that has no entry.
create or replace function public.open_journal_entry(p_entry_date date)
returns public.journal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_couple  uuid := private.my_couple_id();
  entry      public.journal_entries;
begin
  if my_couple is null then
    raise exception 'Start or join a space first.';
  end if;
  if p_entry_date is null then
    raise exception 'Pick a day first.';
  end if;

  insert into public.journal_entries (couple_id, entry_date)
  values (my_couple, p_entry_date)
  on conflict (couple_id, entry_date) do nothing;

  select * into entry
  from public.journal_entries
  where couple_id = my_couple and entry_date = p_entry_date;

  return entry;
end;
$$;

-- Save the day's note, creating the day's entry if there is none.
--
-- p_expected_revision is the revision the app last saw for that day: 0 if it saw no entry, or a
-- blank page. If the note has been written since (your partner saved in the meantime, or
-- removed the entry), the save is refused with error code BB409 instead of silently replacing
-- their words. Revisions are whole numbers counted by the database, so two saves can never
-- look alike the way two timestamps can.
create or replace function public.save_journal_entry(
  p_entry_date date,
  p_body text,
  p_expected_revision int default 0
)
returns public.journal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_couple  uuid := private.my_couple_id();
  entry      public.journal_entries;
begin
  if my_couple is null then
    raise exception 'Start or join a space first.';
  end if;
  if p_entry_date is null then
    raise exception 'Pick a day first.';
  end if;

  -- Make sure the day has a page, then lock it so two saves cannot interleave.
  insert into public.journal_entries (couple_id, entry_date)
  values (my_couple, p_entry_date)
  on conflict (couple_id, entry_date) do nothing;

  select * into entry
  from public.journal_entries
  where couple_id = my_couple and entry_date = p_entry_date
  for update;

  if not found or entry.revision <> coalesce(p_expected_revision, 0) then
    raise exception 'Your partner changed this note while you were editing it.' using errcode = 'BB409';
  end if;

  update public.journal_entries
  set body = coalesce(p_body, '')
  where id = entry.id
  returning * into entry;

  return entry;
end;
$$;

-- ---------------------------------------------------------------------------
-- Coordination: shared to-dos
-- ---------------------------------------------------------------------------

create table public.todos (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null default private.my_couple_id() references public.couples (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  notes       text not null default '' check (char_length(notes) <= 2000),
  -- An optional saved link (a website, a video, a place).
  url         text check (url is null or char_length(url) between 1 and 2000),
  is_done     boolean not null default false,
  done_at     timestamptz,
  done_by     uuid references public.profiles (id) on delete set null,
  created_by  uuid references public.profiles (id) on delete set null,
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index todos_by_space on public.todos (couple_id, is_done, created_at desc);

-- Record who ticked a to-do off and when; clear that if it is un-ticked.
create or replace function private.stamp_todo_done()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_done and not old.is_done then
    new.done_at := clock_timestamp();
    new.done_by := (select auth.uid());
  elsif not new.is_done and old.is_done then
    new.done_at := null;
    new.done_by := null;
  else
    new.done_at := old.done_at;
    new.done_by := old.done_by;
  end if;
  return new;
end;
$$;

create trigger todos_stamp_insert before insert on public.todos
  for each row execute function private.stamp_created_and_updated();
create trigger todos_stamp_update before update on public.todos
  for each row execute function private.stamp_updated();
create trigger todos_stamp_done before update on public.todos
  for each row execute function private.stamp_todo_done();

-- ---------------------------------------------------------------------------
-- Coordination: requests from one person to the other
-- ---------------------------------------------------------------------------

create table public.requests (
  id             uuid primary key default gen_random_uuid(),
  couple_id      uuid not null default private.my_couple_id() references public.couples (id) on delete cascade,
  from_user      uuid not null references public.profiles (id) on delete cascade,
  to_user        uuid not null references public.profiles (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 200),
  details        text not null default '' check (char_length(details) <= 2000),
  status         text not null default 'open' check (status in ('open', 'accepted', 'declined', 'done', 'cancelled')),
  -- A due date can be exact or rough. due_date is always a real date (for sorting);
  -- due_precision says how to read it: that day, sometime that week, sometime that month.
  due_date       date,
  due_precision  text not null default 'none' check (due_precision in ('none', 'day', 'week', 'month')),
  responded_at   timestamptz,
  completed_at   timestamptz,
  created_by     uuid references public.profiles (id) on delete set null,
  updated_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint request_to_someone_else check (from_user <> to_user),
  constraint due_date_matches_precision check ((due_precision = 'none') = (due_date is null))
);

create index requests_by_space on public.requests (couple_id, status, created_at desc);

-- A new request always comes from the caller, goes to their partner, and starts open.
create or replace function private.address_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.from_user := (select auth.uid());
  new.status := 'open';
  new.responded_at := null;
  new.completed_at := null;

  select m.user_id into new.to_user
  from public.couple_members m
  where m.couple_id = new.couple_id and m.user_id <> new.from_user;

  if new.to_user is null then
    raise exception 'Your partner has not joined your space yet.';
  end if;

  return new;
end;
$$;

create trigger requests_address before insert on public.requests
  for each row execute function private.address_request();
create trigger requests_stamp_insert before insert on public.requests
  for each row execute function private.stamp_created_and_updated();
create trigger requests_stamp_update before update on public.requests
  for each row execute function private.stamp_updated();

-- Move a request along. Who may do what:
--   the person asked:   open -> accepted | declined | done,   accepted -> done | declined
--   the person asking:  open | accepted -> cancelled
create or replace function public.set_request_status(p_request_id uuid, p_status text)
returns public.requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller   uuid := (select auth.uid());
  request  public.requests;
  allowed  boolean;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into request from public.requests where id = p_request_id for update;

  if not found or not private.is_couple_member(request.couple_id) then
    raise exception 'That request could not be found.';
  end if;

  allowed := case
    when caller = request.to_user   and request.status = 'open'     and p_status in ('accepted', 'declined', 'done') then true
    when caller = request.to_user   and request.status = 'accepted' and p_status in ('done', 'declined')             then true
    when caller = request.from_user and request.status in ('open', 'accepted') and p_status = 'cancelled'            then true
    else false
  end;

  if not allowed then
    raise exception 'You cannot change this request that way.';
  end if;

  update public.requests
  set status       = p_status,
      responded_at = case when request.status = 'open' and p_status <> 'cancelled' then clock_timestamp() else responded_at end,
      completed_at = case when p_status = 'done' then clock_timestamp() else completed_at end
  where id = request.id
  returning * into request;

  return request;
end;
$$;

-- ---------------------------------------------------------------------------
-- Projects: a goal you define, and updates that move a progress bar
-- ---------------------------------------------------------------------------

create table public.projects (
  id             uuid primary key default gen_random_uuid(),
  couple_id      uuid not null default private.my_couple_id() references public.couples (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 80),
  description    text not null default '' check (char_length(description) <= 2000),
  -- The measure you chose, e.g. metric_name "Gym sessions", unit "sessions"; or "Weight", "kg".
  metric_name    text not null default 'Progress' check (char_length(metric_name) between 1 and 40),
  unit           text not null default '%' check (char_length(unit) <= 16),
  start_value    numeric not null default 0,
  target_value   numeric not null default 100,
  -- Kept up to date by the database from the project's updates; the app cannot write it.
  current_value  numeric not null default 0,
  -- 'set': each update states the new total ("now at 75"). 'add': each update adds an amount ("+3").
  update_mode    text not null default 'set' check (update_mode in ('set', 'add')),
  status         text not null default 'active' check (status in ('active', 'completed', 'archived')),
  -- How far from start to target, from 0 to 1. Works for goals that go down as well as up.
  progress       numeric generated always as (
                   round(least(1, greatest(0, (current_value - start_value) / nullif(target_value - start_value, 0))), 4)
                 ) stored,
  created_by     uuid references public.profiles (id) on delete set null,
  updated_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, couple_id),
  constraint goal_differs_from_start check (target_value <> start_value)
);

create index projects_by_space on public.projects (couple_id, status, created_at desc);

create table public.project_updates (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null default private.my_couple_id(),
  project_id  uuid not null,
  note        text not null default '' check (char_length(note) <= 2000),
  -- In a 'set' project: the new total. In an 'add' project: the amount added. Null for a note-only update.
  value       numeric,
  photo_path  text,
  -- The order updates were posted in, counted by the database. In a 'set' project the newest
  -- update with a value is the current value; a timestamp alone could tie.
  seq         bigint generated always as identity,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  foreign key (project_id, couple_id) references public.projects (id, couple_id) on delete cascade,
  constraint update_says_something check (note <> '' or value is not null or photo_path is not null),
  constraint update_photo_in_own_space_folder check (photo_path is null or photo_path like couple_id::text || '/%')
);

create index project_updates_by_project on public.project_updates (project_id, seq desc);

-- Work out a project's current value from its updates.
create or replace function private.recompute_project_value(p_project_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.projects p
  set current_value = case p.update_mode
    when 'add' then
      p.start_value + coalesce((select sum(u.value) from public.project_updates u where u.project_id = p.id), 0)
    else
      coalesce(
        (select u.value from public.project_updates u
         where u.project_id = p.id and u.value is not null
         order by u.seq desc
         limit 1),
        p.start_value)
  end
  where p.id = p_project_id;
$$;

create or replace function private.refresh_project_after_update_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.recompute_project_value(old.project_id);
  else
    perform private.recompute_project_value(new.project_id);
  end if;
  return null;
end;
$$;

create or replace function private.refresh_project_after_goal_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.recompute_project_value(new.id);
  return null;
end;
$$;

-- A new project starts at its start value.
create or replace function private.start_project_at_start_value()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.current_value := new.start_value;
  return new;
end;
$$;

create trigger projects_start_value before insert on public.projects
  for each row execute function private.start_project_at_start_value();
create trigger projects_stamp_insert before insert on public.projects
  for each row execute function private.stamp_created_and_updated();
create trigger projects_stamp_update before update on public.projects
  for each row execute function private.stamp_updated();
create trigger projects_goal_changed after update of start_value, update_mode on public.projects
  for each row execute function private.refresh_project_after_goal_change();

create trigger project_updates_stamp_insert before insert on public.project_updates
  for each row execute function private.stamp_created();
create trigger project_updates_changed after insert or update of value or delete on public.project_updates
  for each row execute function private.refresh_project_after_update_change();

-- ---------------------------------------------------------------------------
-- Privileges: nothing by default, then exactly the columns the app writes
-- ---------------------------------------------------------------------------

revoke all on
  public.journal_entries, public.journal_photos, public.journal_comments,
  public.todos, public.requests, public.projects, public.project_updates
from anon, authenticated;

grant select on
  public.journal_entries, public.journal_photos, public.journal_comments,
  public.todos, public.requests, public.projects, public.project_updates
to authenticated;

-- Journal entries are written only through open_journal_entry and save_journal_entry.
grant delete on public.journal_entries to authenticated;

grant insert (entry_id, storage_path, caption, width, height, taken_at, sort_order, is_highlight),
      update (caption, sort_order, is_highlight),
      delete
  on public.journal_photos to authenticated;

grant insert (entry_id, body), update (body), delete on public.journal_comments to authenticated;

grant insert (title, notes, url), update (title, notes, url, is_done), delete on public.todos to authenticated;

grant insert (title, details, due_date, due_precision),
      update (title, details, due_date, due_precision),
      delete
  on public.requests to authenticated;

grant insert (name, description, metric_name, unit, start_value, target_value, update_mode),
      update (name, description, metric_name, unit, start_value, target_value, update_mode, status),
      delete
  on public.projects to authenticated;

grant insert (project_id, note, value, photo_path), update (note, value), delete on public.project_updates to authenticated;

revoke execute on function private.my_couple_id()                 from public, anon;
revoke execute on function private.uuid_or_null(text)             from public, anon;
revoke execute on function private.recompute_project_value(uuid)  from public, anon, authenticated;
grant  execute on function private.my_couple_id()                 to authenticated;
grant  execute on function private.uuid_or_null(text)             to authenticated;

revoke execute on function public.open_journal_entry(date)            from public, anon;
revoke execute on function public.save_journal_entry(date, text, int) from public, anon;
revoke execute on function public.set_request_status(uuid, text)      from public, anon;
grant  execute on function public.open_journal_entry(date)            to authenticated;
grant  execute on function public.save_journal_entry(date, text, int) to authenticated;
grant  execute on function public.set_request_status(uuid, text)      to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.journal_entries  enable row level security;
alter table public.journal_photos   enable row level security;
alter table public.journal_comments enable row level security;
alter table public.todos            enable row level security;
alter table public.requests         enable row level security;
alter table public.projects         enable row level security;
alter table public.project_updates  enable row level security;

-- Journal entries: either member may read and remove; adding and editing go through
-- open_journal_entry and save_journal_entry (see above), not through the table.
-- Photos and to-dos: either member may read, add, edit and remove.
create policy "Members read journal entries"   on public.journal_entries for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members remove journal entries" on public.journal_entries for delete to authenticated using (private.is_couple_member(couple_id));

create policy "Members read journal photos"   on public.journal_photos for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add journal photos"    on public.journal_photos for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Members edit journal photos"   on public.journal_photos for update to authenticated using (private.is_couple_member(couple_id)) with check (private.is_couple_member(couple_id));
create policy "Members remove journal photos" on public.journal_photos for delete to authenticated using (private.is_couple_member(couple_id));

create policy "Members read to-dos"   on public.todos for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add to-dos"    on public.todos for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Members edit to-dos"   on public.todos for update to authenticated using (private.is_couple_member(couple_id)) with check (private.is_couple_member(couple_id));
create policy "Members remove to-dos" on public.todos for delete to authenticated using (private.is_couple_member(couple_id));

-- Comments and project updates: either member reads and adds; only the author edits or removes.
create policy "Members read comments"   on public.journal_comments for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add comments"    on public.journal_comments for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Authors edit comments"   on public.journal_comments for update to authenticated using (created_by = (select auth.uid()) and private.is_couple_member(couple_id)) with check (created_by = (select auth.uid()) and private.is_couple_member(couple_id));
create policy "Authors remove comments" on public.journal_comments for delete to authenticated using (created_by = (select auth.uid()) and private.is_couple_member(couple_id));

create policy "Members read project updates"   on public.project_updates for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add project updates"    on public.project_updates for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Authors edit project updates"   on public.project_updates for update to authenticated using (created_by = (select auth.uid()) and private.is_couple_member(couple_id)) with check (created_by = (select auth.uid()) and private.is_couple_member(couple_id));
create policy "Authors remove project updates" on public.project_updates for delete to authenticated using (created_by = (select auth.uid()) and private.is_couple_member(couple_id));

-- Projects: either member may read, add, edit and remove.
create policy "Members read projects"   on public.projects for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add projects"    on public.projects for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Members edit projects"   on public.projects for update to authenticated using (private.is_couple_member(couple_id)) with check (private.is_couple_member(couple_id));
create policy "Members remove projects" on public.projects for delete to authenticated using (private.is_couple_member(couple_id));

-- Requests: both members read. Only the person asking may reword or remove one, and only while
-- it is still open. Status changes go through set_request_status.
create policy "Members read requests"       on public.requests for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add requests"        on public.requests for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Askers edit open requests"   on public.requests for update to authenticated using (from_user = (select auth.uid()) and status = 'open') with check (from_user = (select auth.uid()) and status = 'open');
create policy "Askers remove open requests" on public.requests for delete to authenticated using (from_user = (select auth.uid()) and status = 'open');

-- ---------------------------------------------------------------------------
-- Files: one private bucket, one folder per space
-- ---------------------------------------------------------------------------
-- Paths look like  <space id>/journal/<entry id>/<file>.jpg  or  <space id>/projects/<project id>/<file>.jpg
-- and a member may only touch files whose first folder is their own space's id.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('couple-media', 'couple-media', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "Bababoi: members view their space's files"
  on storage.objects for select to authenticated
  using (bucket_id = 'couple-media' and private.is_couple_member(private.uuid_or_null((storage.foldername(name))[1])));

create policy "Bababoi: members add files to their space"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'couple-media' and private.is_couple_member(private.uuid_or_null((storage.foldername(name))[1])));

create policy "Bababoi: members remove their space's files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'couple-media' and private.is_couple_member(private.uuid_or_null((storage.foldername(name))[1])));

-- ---------------------------------------------------------------------------
-- Live sync: let the app hear about changes as they happen
-- ---------------------------------------------------------------------------
-- (Listeners still only receive rows the policies above let them read.)

do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array[
      'couple_members',
      'journal_entries', 'journal_photos', 'journal_comments',
      'todos', 'requests', 'projects', 'project_updates'
    ] loop
      -- Skip any table that is already being broadcast, so this file can be re-run safely.
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;
