-- Bababoi foundations
--
-- People, couple spaces, and the rules for who may see what.
--
--   profiles         one row per signed-up person (created automatically at sign-up)
--   couples          a shared space; everything else in the app will hang off one of these
--   couple_members   who belongs to which space (at most two people, one space per person)
--
-- Nobody reads or writes these tables freely. Row-level security limits every query to the
-- caller's own space, and a space is only ever created or joined through the two functions
-- at the bottom (create_couple, join_couple), which enforce the two-person limit.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null default '' check (char_length(display_name) <= 60),
  created_at    timestamptz not null default now()
);

create table public.couples (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'Our space' check (char_length(name) between 1 and 60),
  -- What a partner types to join. Inert once the space has two members.
  invite_code  text not null unique,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

create table public.couple_members (
  couple_id  uuid not null references public.couples (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (couple_id, user_id),
  constraint one_space_per_person unique (user_id)
);

alter table public.profiles       enable row level security;
alter table public.couples        enable row level security;
alter table public.couple_members enable row level security;

-- ---------------------------------------------------------------------------
-- Helpers (in a schema the app's API cannot call directly)
-- ---------------------------------------------------------------------------

create schema if not exists private;

-- Is the caller a member of this space?
-- SECURITY DEFINER so the membership policies below can ask without recursing into themselves.
create or replace function private.is_couple_member(target_couple uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.couple_members m
    where m.couple_id = target_couple
      and m.user_id = (select auth.uid())
  );
$$;

-- Does the caller share a space with this person?
create or replace function private.shares_space_with(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.couple_members mine
    join public.couple_members theirs on theirs.couple_id = mine.couple_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = other_user
  );
$$;

-- An 8-character invite code from letters and digits that are hard to misread
-- (no I, L, O, 0 or 1), drawn from a cryptographically strong random source.
create or replace function private.new_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet     constant text  := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  -- Byte positions of a random UUID that are fully random (6 and 8 carry fixed version bits).
  positions    constant int[] := array[0, 1, 2, 3, 4, 5, 10, 11];
  random_bytes bytea := uuid_send(gen_random_uuid());
  code         text  := '';
  byte_index   int;
begin
  foreach byte_index in array positions loop
    code := code || substr(alphabet, 1 + (get_byte(random_bytes, byte_index) % length(alphabet)), 1);
  end loop;
  return code;
end;
$$;

-- Give every new sign-up a profile, taking the name they typed on the sign-up screen.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Creating and joining a space (the only way membership ever changes)
-- ---------------------------------------------------------------------------

-- Start a new space with the caller as its first member. Returns the space id.
create or replace function public.create_couple(space_name text default 'Our space')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller      uuid := (select auth.uid());
  clean_name  text := left(coalesce(nullif(btrim(space_name), ''), 'Our space'), 60);
  new_id      uuid;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  if exists (select 1 from public.couple_members where user_id = caller) then
    raise exception 'You are already in a space.';
  end if;

  -- Covers an account that predates the sign-up trigger.
  insert into public.profiles (id) values (caller) on conflict (id) do nothing;

  loop
    begin
      insert into public.couples (name, invite_code, created_by)
      values (clean_name, private.new_invite_code(), caller)
      returning id into new_id;
      exit;
    exception when unique_violation then
      -- The random invite code is already taken (vanishingly rare): draw another.
    end;
  end loop;

  begin
    insert into public.couple_members (couple_id, user_id) values (new_id, caller);
  exception when unique_violation then
    -- Two "create" requests from the same person raced; the other one won.
    raise exception 'You are already in a space.';
  end;

  return new_id;
end;
$$;

-- Join a partner's space using their invite code. Returns the space id.
create or replace function public.join_couple(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller        uuid := (select auth.uid());
  target        uuid;
  member_count  int;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  if exists (select 1 from public.couple_members where user_id = caller) then
    raise exception 'You are already in a space.';
  end if;

  -- Lock the space row so two people joining at the same moment are handled one after the other.
  select id into target
  from public.couples
  where invite_code = upper(btrim(code))
  for update;

  if target is null then
    raise exception 'That invite code does not match a space. Check it and try again.';
  end if;

  select count(*) into member_count from public.couple_members where couple_id = target;
  if member_count >= 2 then
    raise exception 'That space already has two people.';
  end if;

  insert into public.profiles (id) values (caller) on conflict (id) do nothing;

  begin
    insert into public.couple_members (couple_id, user_id) values (target, caller);
  exception when unique_violation then
    raise exception 'You are already in a space.';
  end;

  return target;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: start from nothing, then grant exactly what the app needs.
-- (Row-level security below narrows these further to the caller's own rows.)
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.couples, public.couple_members from anon, authenticated;

grant select                        on public.profiles       to authenticated;
grant update (display_name)         on public.profiles       to authenticated;
grant select                        on public.couples        to authenticated;
grant update (name)                 on public.couples        to authenticated;
grant select                        on public.couple_members to authenticated;

grant usage on schema private to authenticated;

revoke execute on function private.is_couple_member(uuid)  from public, anon;
revoke execute on function private.shares_space_with(uuid) from public, anon;
revoke execute on function private.new_invite_code()       from public, anon, authenticated;
revoke execute on function private.handle_new_user()       from public, anon, authenticated;
grant  execute on function private.is_couple_member(uuid)  to authenticated;
grant  execute on function private.shares_space_with(uuid) to authenticated;

revoke execute on function public.create_couple(text) from public, anon;
revoke execute on function public.join_couple(text)   from public, anon;
grant  execute on function public.create_couple(text) to authenticated;
grant  execute on function public.join_couple(text)   to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security policies
-- ---------------------------------------------------------------------------

-- Profiles: you can see yourself and your partner; you can only edit yourself.
create policy "See your own profile and your partner's"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_space_with(id));

create policy "Edit only your own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Spaces: visible and renamable only by their members.
create policy "See your own space"
  on public.couples for select to authenticated
  using (private.is_couple_member(id));

create policy "Rename your own space"
  on public.couples for update to authenticated
  using (private.is_couple_member(id))
  with check (private.is_couple_member(id));

-- Membership: visible only to members of the same space. No insert/update/delete policy exists,
-- so membership can only change through create_couple and join_couple.
create policy "See who is in your space"
  on public.couple_members for select to authenticated
  using (private.is_couple_member(couple_id));
