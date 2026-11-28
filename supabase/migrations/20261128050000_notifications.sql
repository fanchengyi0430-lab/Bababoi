-- Bababoi: notifications
--
-- When one of you does something, the other's phone is told about it, even while the app is
-- closed. This file is the database's side of that:
--
--   notification_settings   one row per person: which kinds of notification they want
--   private.push_tokens     where to reach each person's phone (an Expo push token per install)
--   private.notification_log  what was sent in the last two weeks, for finding out why a
--                             notification did or did not arrive
--   private.nudges          the nudges of the last day (see the end of this file)
--
-- How one is sent: a trigger on the journal, the to-dos and the projects notices what was just
-- done, words a short message, and hands it to Expo's push service over HTTP (the pg_net
-- extension). Expo passes it on to the phone. The request leaves only after the change has been
-- saved, and a notification that cannot be sent never stops the change itself.
--
-- The five kinds a person can switch off (the columns of notification_settings):
--   waiting    something needs their answer: a tick, a heart, a request to remove
--   journal    a new entry, a comment on one, a new favourite
--   todos      a new to-do, a comment on one, one finished together
--   projects   a new project, an update, one finished together
--   nudges     their partner pressed the bell on something, to point them at it
-- Two more settings live in the same row but are used only by the phone, which sets those
-- reminders for itself: special_days and due_dates.
--
-- Only the other person is told, never the one who did it. Changes made without a signed-in
-- person (from the dashboard, say) tell nobody.

-- ---------------------------------------------------------------------------
-- Sending over HTTP
-- ---------------------------------------------------------------------------

-- pg_net lets the database make HTTP requests. Supabase offers it; switch it on if it is not.
-- (A plain Postgres, such as the throw-away one the tests run on, does not have it: there the
-- messages are worded and logged but not sent.)
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net')
     and not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net') then
    create extension pg_net with schema extensions;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Which notifications each person wants
-- ---------------------------------------------------------------------------

-- No row means "everything on". A row appears the first time a person changes a setting.
create table public.notification_settings (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  waiting       boolean not null default true,
  journal       boolean not null default true,
  todos         boolean not null default true,
  projects      boolean not null default true,
  nudges        boolean not null default true,
  special_days  boolean not null default true,
  due_dates     boolean not null default true,
  updated_at    timestamptz not null default now()
);

-- The app reads its own row and changes it only through set_notification_setting below.
revoke all on public.notification_settings from anon, authenticated;
grant select on public.notification_settings to authenticated;

alter table public.notification_settings enable row level security;

create policy "People read their own notification settings" on public.notification_settings
  for select to authenticated using (user_id = (select auth.uid()));

-- Switch one kind on or off for the caller. Returns the caller's settings afterwards.
create or replace function public.set_notification_setting(p_kind text, p_on boolean)
returns public.notification_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller  uuid := (select auth.uid());
  saved   public.notification_settings;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;
  if p_kind is null or p_kind not in ('waiting', 'journal', 'todos', 'projects', 'nudges', 'special_days', 'due_dates') then
    raise exception 'There is no notification setting called "%".', coalesce(p_kind, '');
  end if;
  if p_on is null then
    raise exception 'Say whether to switch it on or off.';
  end if;

  insert into public.notification_settings (user_id) values (caller) on conflict (user_id) do nothing;

  -- p_kind is one of the seven column names checked above.
  execute format(
    'update public.notification_settings set %I = $1, updated_at = clock_timestamp() where user_id = $2 returning *',
    p_kind
  ) using p_on, caller into saved;

  return saved;
end;
$$;

revoke execute on function public.set_notification_setting(text, boolean) from public, anon;
grant  execute on function public.set_notification_setting(text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Where to reach each phone
-- ---------------------------------------------------------------------------

-- An Expo push token names one install of the app on one phone. It is not readable through the
-- app's API at all: phones hand theirs in and take it back through the two functions below.
create table private.push_tokens (
  token       text primary key check (char_length(token) <= 200 and token ~ '^Expo(nent)?PushToken\[[^\]]+\]$'),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  platform    text not null default 'android' check (platform in ('android', 'ios')),
  created_at  timestamptz not null default now(),
  -- The last time the phone handed it in (it does so every time the app opens).
  seen_at     timestamptz not null default now()
);

create index push_tokens_by_user on private.push_tokens (user_id, seen_at desc);

alter table private.push_tokens enable row level security;
revoke all on private.push_tokens from public, anon, authenticated;

-- "This phone is mine": called by the app when it opens. If someone else was signed in on this
-- phone before, the phone now belongs to the caller. Each person keeps their 5 most recent phones.
create or replace function public.register_push_token(p_token text, p_platform text default 'android')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;
  if p_token is null or char_length(p_token) > 200 or p_token !~ '^Expo(nent)?PushToken\[[^\]]+\]$' then
    raise exception 'That is not a push token.';
  end if;
  if p_platform is null or p_platform not in ('android', 'ios') then
    raise exception 'That is not a kind of phone the app knows.';
  end if;

  -- The clock, not the transaction's start: phones handed in one after another keep their order.
  insert into private.push_tokens (token, user_id, platform, seen_at)
  values (p_token, caller, p_platform, clock_timestamp())
  on conflict (token) do update
    set user_id  = excluded.user_id,
        platform = excluded.platform,
        seen_at  = clock_timestamp();

  delete from private.push_tokens t
  where t.user_id = caller
    and t.token not in (
      select kept.token from private.push_tokens kept
      where kept.user_id = caller
      order by kept.seen_at desc, kept.token
      limit 5
    );
end;
$$;

-- "Stop telling this phone": called by the app just before signing out.
create or replace function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;
  delete from private.push_tokens t where t.token = p_token and t.user_id = caller;
end;
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text)     from public, anon;
grant  execute on function public.register_push_token(text, text) to authenticated;
grant  execute on function public.unregister_push_token(text)     to authenticated;

-- ---------------------------------------------------------------------------
-- What was sent
-- ---------------------------------------------------------------------------

create table private.notification_log (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  recipient   uuid not null references public.profiles (id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text not null,
  -- The page the notification opens.
  url         text not null,
  -- How many phones it went to (0: the person has no phone registered, so nothing was sent).
  phones      int not null,
  -- pg_net's number for the request; its answer is in net._http_response for a few hours.
  request_id  bigint
);

create index notification_log_by_time on private.notification_log (created_at);

alter table private.notification_log enable row level security;
revoke all on private.notification_log from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Wording helpers
-- ---------------------------------------------------------------------------

-- The name to call someone by in a notification.
create or replace function private.name_of(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nullif(btrim(p.display_name), '') from public.profiles p where p.id = p_user),
    'Your partner'
  );
$$;

-- One line of at most p_max characters: line breaks and runs of spaces become one space, and
-- text that is too long ends in an ellipsis.
create or replace function private.clip(p_text text, p_max int default 120)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when char_length(line) <= p_max then line
    else btrim(left(line, p_max - 1)) || '…'
  end
  from (select btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')) as line) as tidy;
$$;

-- "Nov 27"
create or replace function private.short_day(p_day date)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(p_day, 'FMMon FMDD');
$$;

-- A number without needless zeros: 3, 1.5, 100.
create or replace function private.plain_number(p_value numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value::text like '%.%' then rtrim(rtrim(p_value::text, '0'), '.')
    else p_value::text
  end;
$$;

-- A number with its unit: "3 sessions", "$1850", "75 kg", "40".
create or replace function private.with_unit(p_value numeric, p_unit text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when btrim(coalesce(p_unit, '')) = '' then private.plain_number(p_value)
    when btrim(p_unit) in ('$', '€', '£', '¥') then btrim(p_unit) || private.plain_number(p_value)
    when btrim(p_unit) = '%' then private.plain_number(p_value) || '%'
    else private.plain_number(p_value) || ' ' || btrim(p_unit)
  end;
$$;

-- ---------------------------------------------------------------------------
-- Telling the other person
-- ---------------------------------------------------------------------------

-- Sends one notification to everyone in the space except the person doing this, leaving out
-- anyone who has switched that kind off. Never raises: whatever goes wrong here, the change
-- that set it off is still saved.
create or replace function private.notify_partner(
  p_couple uuid,
  p_kind   text,
  p_title  text,
  p_body   text,
  p_url    text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor       uuid := (select auth.uid());
  recipient   record;
  messages    jsonb;
  phone_count int;
  request     bigint;
  can_send    boolean;
begin
  if actor is null or p_couple is null then
    return;
  end if;

  can_send := exists (
    select 1
    from pg_catalog.pg_proc f
    join pg_catalog.pg_namespace n on n.oid = f.pronamespace
    where n.nspname = 'net' and f.proname = 'http_post'
  );

  for recipient in
    select m.user_id
    from public.couple_members m
    left join public.notification_settings s on s.user_id = m.user_id
    where m.couple_id = p_couple
      and m.user_id <> actor
      and coalesce(
            case p_kind
              when 'waiting'  then s.waiting
              when 'journal'  then s.journal
              when 'todos'    then s.todos
              when 'projects' then s.projects
              when 'nudges'   then s.nudges
            end,
            true)
  loop
    select count(*)::int,
           jsonb_agg(jsonb_build_object(
             'to',        t.token,
             'title',     p_title,
             'body',      p_body,
             'data',      jsonb_build_object('url', p_url, 'kind', p_kind),
             'sound',     'default',
             -- The Android channel the app creates when it opens ("From your partner").
             'channelId', 'partner',
             'priority',  'high'
           ))
      into phone_count, messages
    from private.push_tokens t
    where t.user_id = recipient.user_id;

    request := null;
    if phone_count > 0 and can_send then
      select net.http_post(
               url     := 'https://exp.host/--/api/v2/push/send',
               body    := messages,
               headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
               timeout_milliseconds := 5000
             )
        into request;
    end if;

    insert into private.notification_log (recipient, kind, title, body, url, phones, request_id)
    values (recipient.user_id, p_kind, p_title, p_body, p_url, phone_count, request);
  end loop;

  delete from private.notification_log where created_at < now() - interval '14 days';
exception when others then
  raise warning 'Bababoi: a notification could not be sent (%).', sqlerrm;
end;
$$;

-- ---------------------------------------------------------------------------
-- What sets a notification off
-- ---------------------------------------------------------------------------
--
-- Every function below is a trigger that runs after a change has been made, reads what changed,
-- and calls notify_partner. They are SECURITY DEFINER so that they can call it; none of them
-- can be called by the app.

-- The journal: a new entry, the first heart, a new favourite, a request to remove.
create or replace function private.tell_about_journal_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  who   text := private.name_of(actor);
  url   text := '/day/' || new.entry_date::text;
  day   text := private.short_day(new.entry_date);
begin
  if tg_op = 'INSERT' then
    perform private.notify_partner(
      new.couple_id, 'journal',
      who || ' added to the journal',
      case when btrim(new.body) = '' then 'A new entry for ' || day || '.'
           else day || ': ' || private.clip(split_part(btrim(new.body), E'\n', 1)) end,
      url);
    return new;
  end if;

  -- The second heart: it is a favourite now.
  if old.favourite_agreed_at is null and new.favourite_agreed_at is not null then
    perform private.notify_partner(
      new.couple_id, 'journal',
      'A new favourite',
      who || ' hearted the entry from ' || day || ' too.',
      url);
  -- The first heart, put there by the person doing this.
  elsif new.favourite_agreed_at is null
        and new.favourite_asked_by is not null
        and new.favourite_asked_by is distinct from old.favourite_asked_by
        and new.favourite_asked_by = actor then
    perform private.notify_partner(
      new.couple_id, 'waiting',
      who || ' hearted an entry',
      day || ': add your heart to make it a favourite.',
      url);
  end if;

  if old.removal_asked_by is null and new.removal_asked_by is not null then
    perform private.notify_partner(
      new.couple_id, 'waiting',
      who || ' asked to remove an entry',
      'The one from ' || day || '. It is removed only if you agree.',
      url);
  end if;

  return new;
end;
$$;

create trigger journal_entries_tell after insert or update on public.journal_entries
  for each row execute function private.tell_about_journal_entry();

-- A comment on a journal entry.
create or replace function private.tell_about_journal_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  entry_day date;
begin
  select e.entry_date into entry_day from public.journal_entries e where e.id = new.entry_id;
  if entry_day is not null then
    perform private.notify_partner(
      new.couple_id, 'journal',
      private.name_of((select auth.uid())) || ' commented on ' || private.short_day(entry_day),
      private.clip(new.body),
      '/day/' || entry_day::text);
  end if;
  return new;
end;
$$;

create trigger journal_comments_tell after insert on public.journal_comments
  for each row execute function private.tell_about_journal_comment();

-- To-dos: a new one, the first tick, finished together, a request to remove a finished one.
create or replace function private.tell_about_todo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  who   text := private.name_of(actor);
  what  text := '“' || private.clip(new.title, 80) || '”';
begin
  if tg_op = 'INSERT' then
    perform private.notify_partner(
      new.couple_id, 'todos',
      who || ' added a to-do',
      private.clip(new.title),
      '/lists');
    return new;
  end if;

  -- The second tick: finished, and filed in the journal.
  if old.finished_at is null and new.finished_at is not null then
    perform private.notify_partner(
      new.couple_id, 'todos',
      'Finished together',
      what || ' is done. It is in the journal now.',
      case when new.journal_date is null then '/journal' else '/day/' || new.journal_date::text end);
  -- The first tick, put there by the person doing this.
  elsif new.finished_at is null
        and new.marked_done_by is not null
        and new.marked_done_by is distinct from old.marked_done_by
        and new.marked_done_by = actor then
    perform private.notify_partner(
      new.couple_id, 'waiting',
      who || ' ticked a to-do',
      what || ' is waiting for your tick.',
      '/');
  end if;

  if old.removal_asked_by is null and new.removal_asked_by is not null and new.removed_at is null then
    perform private.notify_partner(
      new.couple_id, 'waiting',
      who || ' asked to remove a finished to-do',
      what || ' is taken out of the journal only if you agree.',
      case when new.journal_date is null then '/' else '/day/' || new.journal_date::text end);
  end if;

  return new;
end;
$$;

create trigger todos_tell after insert or update on public.todos
  for each row execute function private.tell_about_todo();

-- A comment on a to-do.
create or replace function private.tell_about_todo_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  todo public.todos;
begin
  select * into todo from public.todos t where t.id = new.todo_id;
  if found then
    perform private.notify_partner(
      new.couple_id, 'todos',
      private.name_of((select auth.uid())) || ' on “' || private.clip(todo.title, 60) || '”',
      private.clip(new.body),
      case when todo.finished_at is not null and todo.journal_date is not null
           then '/day/' || todo.journal_date::text else '/lists' end);
  end if;
  return new;
end;
$$;

create trigger todo_comments_tell after insert on public.todo_comments
  for each row execute function private.tell_about_todo_comment();

-- Projects: a new one, the first "finished" tick, finished together, a request to remove.
create or replace function private.tell_about_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  who   text := private.name_of(actor);
  what  text := '“' || private.clip(new.name, 80) || '”';
  url   text := '/project/' || new.id::text;
begin
  if tg_op = 'INSERT' then
    perform private.notify_partner(
      new.couple_id, 'projects',
      who || ' started a project',
      private.clip(new.name),
      url);
    return new;
  end if;

  -- The second tick: finished.
  if old.finish_agreed_at is null and new.finish_agreed_at is not null then
    perform private.notify_partner(
      new.couple_id, 'projects',
      'Finished together',
      what || ' is finished. Well done, you two.',
      url);
  -- The first tick, put there by the person doing this.
  elsif new.finish_agreed_at is null
        and new.finish_asked_by is not null
        and new.finish_asked_by is distinct from old.finish_asked_by
        and new.finish_asked_by = actor then
    perform private.notify_partner(
      new.couple_id, 'waiting',
      who || ' ticked a project as finished',
      what || ' is waiting for your tick.',
      url);
  end if;

  if old.removal_asked_by is null and new.removal_asked_by is not null then
    perform private.notify_partner(
      new.couple_id, 'waiting',
      who || ' asked to remove a project',
      what || ' is removed only if you agree.',
      url);
  end if;

  return new;
end;
$$;

create trigger projects_tell after insert or update on public.projects
  for each row execute function private.tell_about_project();

-- An update posted on a project.
create or replace function private.tell_about_project_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  project public.projects;
  change  text;
  words   text := private.clip(new.note);
begin
  select * into project from public.projects p where p.id = new.project_id;
  if not found then
    return new;
  end if;

  -- "+3 sessions", "−1.5 kg", or "Now 75 kg"; nothing when the update carries no number.
  change := case
    when new.value is null then null
    when project.update_mode = 'add' and new.value < 0 then '−' || private.with_unit(abs(new.value), project.unit)
    when project.update_mode = 'add' then '+' || private.with_unit(new.value, project.unit)
    else 'Now ' || private.with_unit(new.value, project.unit)
  end;

  perform private.notify_partner(
    new.couple_id, 'projects',
    private.name_of((select auth.uid())) || ' updated “' || private.clip(project.name, 60) || '”',
    case
      when change is not null and words <> '' then change || ' · ' || words
      when change is not null then change
      when words <> '' then words
      else 'A new photo.'
    end,
    '/project/' || project.id::text);
  return new;
end;
$$;

create trigger project_updates_tell after insert on public.project_updates
  for each row execute function private.tell_about_project_update();

-- ---------------------------------------------------------------------------
-- None of the above can be called by the app
-- ---------------------------------------------------------------------------

revoke execute on function private.name_of(uuid)                              from public, anon, authenticated;
revoke execute on function private.clip(text, int)                            from public, anon, authenticated;
revoke execute on function private.short_day(date)                            from public, anon, authenticated;
revoke execute on function private.plain_number(numeric)                      from public, anon, authenticated;
revoke execute on function private.with_unit(numeric, text)                   from public, anon, authenticated;
revoke execute on function private.notify_partner(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function private.tell_about_journal_entry()                 from public, anon, authenticated;
revoke execute on function private.tell_about_journal_comment()               from public, anon, authenticated;
revoke execute on function private.tell_about_todo()                          from public, anon, authenticated;
revoke execute on function private.tell_about_todo_comment()                  from public, anon, authenticated;
revoke execute on function private.tell_about_project()                       from public, anon, authenticated;
revoke execute on function private.tell_about_project_update()                from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- A nudge: one of you points the other at something, by hand
-- ---------------------------------------------------------------------------

-- The nudges of the last day. Kept only so that the same nudge cannot be sent again and again.
create table private.nudges (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default clock_timestamp(),
  sender      uuid not null references public.profiles (id) on delete cascade,
  what        text not null,
  item_id     uuid not null
);

create index nudges_by_sender on private.nudges (sender, created_at desc);

alter table private.nudges enable row level security;
revoke all on private.nudges from public, anon, authenticated;

-- "Look at this": sends your partner a notification about one journal entry, to-do or project.
--   p_what  'entry', 'todo' or 'project'
--   p_id    which one
-- Returns what became of it, so that the app can say so:
--   'sent'         it is on its way to your partner's phone
--   'too_soon'     you nudged about this same thing less than a minute ago
--   'too_many'     you have sent 30 nudges in the last hour
--   'alone'        nobody else is in the space yet
--   'muted'        your partner has switched nudges off
--   'unreachable'  your partner has no phone signed up for notifications
create or replace function public.nudge_partner(p_what text, p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller   uuid := (select auth.uid());
  space    uuid;
  about    text;
  url      text;
  waiting  boolean;
  partner  uuid;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  -- What it is about, the page it opens, and whether it is waiting for the other person's answer
  -- (the caller has ticked it, hearted it or asked to remove it, and the other has not answered).
  if p_what = 'entry' then
    select e.couple_id,
           'Journal, ' || private.short_day(e.entry_date)
             || case when btrim(e.body) = '' then ''
                     else ': ' || private.clip(split_part(btrim(e.body), E'\n', 1), 80) end,
           '/day/' || e.entry_date::text,
           coalesce((e.favourite_agreed_at is null and e.favourite_asked_by = caller) or e.removal_asked_by = caller, false)
      into space, about, url, waiting
    from public.journal_entries e
    where e.id = p_id;
  elsif p_what = 'todo' then
    -- One in the recycle bin cannot be nudged about.
    select t.couple_id,
           'To-do: ' || private.clip(t.title, 80),
           case when t.finished_at is not null and t.journal_date is not null then '/day/' || t.journal_date::text
                else '/lists' end,
           coalesce((t.finished_at is null and t.marked_done_by = caller) or t.removal_asked_by = caller, false)
      into space, about, url, waiting
    from public.todos t
    where t.id = p_id and t.removed_at is null;
  elsif p_what = 'project' then
    select p.couple_id,
           'Project: ' || private.clip(p.name, 80),
           '/project/' || p.id::text,
           coalesce((p.finish_agreed_at is null and p.finish_asked_by = caller) or p.removal_asked_by = caller, false)
      into space, about, url, waiting
    from public.projects p
    where p.id = p_id;
  else
    raise exception 'That is not something a nudge can be about.';
  end if;

  -- The same answer whether it does not exist or belongs to another couple.
  if space is null or not exists (
       select 1 from public.couple_members m where m.couple_id = space and m.user_id = caller) then
    raise exception 'That is not here any more.';
  end if;

  select m.user_id into partner
  from public.couple_members m
  where m.couple_id = space and m.user_id <> caller
  limit 1;
  if partner is null then
    return 'alone';
  end if;

  delete from private.nudges n where n.created_at < clock_timestamp() - interval '1 day';

  if exists (
       select 1 from private.nudges n
       where n.sender = caller and n.what = p_what and n.item_id = p_id
         and n.created_at > clock_timestamp() - interval '1 minute') then
    return 'too_soon';
  end if;
  if (select count(*) from private.nudges n
      where n.sender = caller and n.created_at > clock_timestamp() - interval '1 hour') >= 30 then
    return 'too_many';
  end if;

  if not coalesce((select s.nudges from public.notification_settings s where s.user_id = partner), true) then
    return 'muted';
  end if;
  if not exists (select 1 from private.push_tokens t where t.user_id = partner) then
    return 'unreachable';
  end if;

  insert into private.nudges (sender, what, item_id) values (caller, p_what, p_id);

  perform private.notify_partner(
    space, 'nudges',
    private.name_of(caller) || ' nudged you',
    about || case when waiting then ' · waiting for your answer' else '' end,
    url);

  return 'sent';
end;
$$;

revoke execute on function public.nudge_partner(text, uuid) from public, anon;
grant  execute on function public.nudge_partner(text, uuid) to authenticated;
