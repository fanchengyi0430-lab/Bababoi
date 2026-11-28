-- Bababoi: several journal entries a day, favourites by two hearts, and removal by two people
--
-- What changes:
--   * A day can hold several entries. Each entry has its own set of photos, its own note and
--     its own comments. (Before, a day had exactly one entry. The entries that already exist
--     stay as they are: each becomes the first entry of its day.)
--   * Favourites are picked per entry, not per photo. Each person has their own heart, and only
--     they can switch it on or off. When both hearts are on, the entry is a favourite.
--   * Removing an entry takes both people, the same way finishing a to-do does: one asks, the
--     other agrees, and only then is the entry (with its photos and comments) removed for good.
--   * A single photo can be removed only by the person who added it.
--
-- An entry's two hearts are read this way:
--   favourite_asked_by / favourite_asked_at     the heart that was switched on first
--   favourite_agreed_by / favourite_agreed_at   the second person's heart, which makes it a favourite
--
-- The app never writes journal entries directly. Every change goes through the functions in
-- this file, so none of the rules above can be skipped.

-- ---------------------------------------------------------------------------
-- Several entries a day
-- ---------------------------------------------------------------------------

alter table public.journal_entries drop constraint one_entry_per_day;

create index journal_entries_by_day on public.journal_entries (couple_id, entry_date, created_at);

-- ---------------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------------

-- The two hearts (see the top of this file).
alter table public.journal_entries add column favourite_asked_by  uuid references public.profiles (id) on delete set null;
alter table public.journal_entries add column favourite_asked_at  timestamptz;
alter table public.journal_entries add column favourite_agreed_by uuid references public.profiles (id) on delete set null;
alter table public.journal_entries add column favourite_agreed_at timestamptz;

-- The second heart only exists on top of the first.
alter table public.journal_entries add constraint second_heart_needs_first
  check (favourite_agreed_at is null or favourite_asked_at is not null);

-- Who first asked for the entry to be removed, and when. Empty when nobody has.
alter table public.journal_entries add column removal_asked_by uuid references public.profiles (id) on delete set null;
alter table public.journal_entries add column removal_asked_at timestamptz;

-- ---------------------------------------------------------------------------
-- The app can no longer delete an entry directly, or remove someone else's photo
-- ---------------------------------------------------------------------------

revoke delete on public.journal_entries from authenticated;
drop policy if exists "Members remove journal entries" on public.journal_entries;

-- A photo whose adder has left (created_by is empty) can be removed by either member.
drop policy if exists "Members remove journal photos" on public.journal_photos;
create policy "Adders remove their journal photos" on public.journal_photos for delete to authenticated
  using (
    private.is_couple_member(couple_id)
    and (created_by is null or created_by = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------
-- The old one-entry-a-day functions are replaced by the ones below
-- ---------------------------------------------------------------------------

drop function if exists public.open_journal_entry(date);
drop function if exists public.save_journal_entry(date, text, int);

-- ---------------------------------------------------------------------------
-- Start an entry
-- ---------------------------------------------------------------------------
--
-- Makes a new entry on a day and returns it.
--
--   p_body empty      The entry starts blank, ready for photos. If you already have a blank
--                     entry of your own on that day (nothing written, no photos, no comments,
--                     no hearts, no removal request), that one is returned instead of making
--                     another, so a failed upload does not leave a trail of empty entries.
--   p_body not empty  A new entry is always made, holding those words as its note.
create or replace function public.create_journal_entry(p_entry_date date, p_body text default '')
returns public.journal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller     uuid := (select auth.uid());
  my_couple  uuid := private.my_couple_id();
  words      text := coalesce(p_body, '');
  entry      public.journal_entries;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;
  if my_couple is null then
    raise exception 'Start or join a space first.';
  end if;
  if p_entry_date is null then
    raise exception 'Pick a day first.';
  end if;

  if words = '' then
    select e.* into entry
    from public.journal_entries e
    where e.couple_id = my_couple
      and e.entry_date = p_entry_date
      and e.created_by = caller
      and e.body = ''
      and e.favourite_asked_at is null
      and e.removal_asked_at is null
      and not exists (select 1 from public.journal_photos p where p.entry_id = e.id)
      and not exists (select 1 from public.journal_comments c where c.entry_id = e.id)
    order by e.created_at
    limit 1;

    if found then
      return entry;
    end if;
  end if;

  insert into public.journal_entries (couple_id, entry_date, body)
  values (my_couple, p_entry_date, words)
  returning * into entry;

  return entry;
end;
$$;

-- ---------------------------------------------------------------------------
-- Save an entry's note
-- ---------------------------------------------------------------------------
--
-- p_expected_revision is the revision the app last saw for that entry (0 for a blank note). If
-- the note has been written since (your partner saved in the meantime), the save is refused
-- with error code BB409 instead of silently replacing their words. Revisions are whole numbers
-- counted by the database, so two saves can never look alike the way two timestamps can.
create or replace function public.save_journal_note(
  p_entry_id uuid,
  p_body text,
  p_expected_revision int default 0
)
returns public.journal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller  uuid := (select auth.uid());
  entry   public.journal_entries;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  -- Lock the entry so two saves cannot interleave.
  select * into entry from public.journal_entries where id = p_entry_id for update;

  if not found or not private.is_couple_member(entry.couple_id) then
    raise exception 'That entry could not be found.';
  end if;

  if entry.revision <> coalesce(p_expected_revision, 0) then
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
-- Switch your own heart on or off
-- ---------------------------------------------------------------------------
--
--   p_favourite = true    Switches your heart on. If the other person's heart is already on,
--                         the entry becomes a favourite. Switching your own heart on twice
--                         changes nothing: one person can never make a favourite alone.
--   p_favourite = false   Switches your heart off. It never touches the other person's heart.
--                         If the entry was a favourite it stops being one, and the other
--                         person's heart stays on, waiting for yours again.
create or replace function public.set_journal_favourite(p_entry_id uuid, p_favourite boolean)
returns public.journal_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller  uuid := (select auth.uid());
  entry   public.journal_entries;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into entry from public.journal_entries where id = p_entry_id for update;

  if not found or not private.is_couple_member(entry.couple_id) then
    raise exception 'That entry could not be found.';
  end if;

  -- Heart off: only your own.
  if not coalesce(p_favourite, false) then
    if entry.favourite_agreed_at is not null and entry.favourite_agreed_by is not distinct from caller then
      -- Yours was the second heart: the first stays.
      update public.journal_entries
      set favourite_agreed_by = null,
          favourite_agreed_at = null
      where id = entry.id
      returning * into entry;
    elsif entry.favourite_asked_at is not null and entry.favourite_asked_by is not distinct from caller then
      -- Yours was the first heart: the other person's (if on) becomes the first.
      update public.journal_entries
      set favourite_asked_by  = favourite_agreed_by,
          favourite_asked_at  = favourite_agreed_at,
          favourite_agreed_by = null,
          favourite_agreed_at = null
      where id = entry.id
      returning * into entry;
    end if;
    return entry;
  end if;

  -- Nobody's heart is on yet: yours is the first.
  if entry.favourite_asked_at is null then
    update public.journal_entries
    set favourite_asked_by = caller,
        favourite_asked_at = clock_timestamp()
    where id = entry.id
    returning * into entry;
    return entry;
  end if;

  -- Yours is already on (as the first or the second): nothing changes.
  if entry.favourite_asked_by is not distinct from caller
     or (entry.favourite_agreed_at is not null and entry.favourite_agreed_by is not distinct from caller) then
    return entry;
  end if;

  -- Both hearts are already on, and neither is yours (only possible in a space of three or
  -- more, which the app does not make): nothing changes.
  if entry.favourite_agreed_at is not null then
    return entry;
  end if;

  -- The other person's heart is on and now yours is too: a favourite.
  update public.journal_entries
  set favourite_agreed_by = caller,
      favourite_agreed_at = clock_timestamp()
  where id = entry.id
  returning * into entry;

  return entry;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ask for an entry to be removed, or take your request back
-- ---------------------------------------------------------------------------
--
--   p_remove = true    Records your request. When the other person has already asked, the
--                      entry is removed for good, together with its photos and comments.
--                      One person asking twice changes nothing: nobody removes an entry alone.
--   p_remove = false   Takes your own request back. It never touches the other person's.
--
-- Returns  { "removed": false, "paths": [] }  while the entry still exists, and
--          { "removed": true,  "paths": [...] }  when this call removed it. "paths" are the
-- entry's photo files in the "couple-media" bucket: the database cannot delete files, so the
-- app that made the call removes them.
create or replace function public.set_journal_entry_removal(p_entry_id uuid, p_remove boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller  uuid := (select auth.uid());
  entry   public.journal_entries;
  files   text[];
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into entry from public.journal_entries where id = p_entry_id for update;

  if not found or not private.is_couple_member(entry.couple_id) then
    raise exception 'That entry could not be found.';
  end if;

  -- Taking a request back: only your own.
  if not coalesce(p_remove, false) then
    if entry.removal_asked_at is not null and entry.removal_asked_by is not distinct from caller then
      update public.journal_entries
      set removal_asked_by = null,
          removal_asked_at = null
      where id = entry.id;
    end if;
    return jsonb_build_object('removed', false, 'paths', '[]'::jsonb);
  end if;

  -- Nobody has asked yet: yours is the first request.
  if entry.removal_asked_at is null then
    update public.journal_entries
    set removal_asked_by = caller,
        removal_asked_at = clock_timestamp()
    where id = entry.id;
    return jsonb_build_object('removed', false, 'paths', '[]'::jsonb);
  end if;

  -- You already asked: still waiting for the other person.
  if entry.removal_asked_by is not distinct from caller then
    return jsonb_build_object('removed', false, 'paths', '[]'::jsonb);
  end if;

  -- The other person asked and now you have too: gone for good.
  select coalesce(array_agg(p.storage_path order by p.sort_order, p.created_at), '{}')
  into files
  from public.journal_photos p
  where p.entry_id = entry.id;

  delete from public.journal_entries where id = entry.id;

  return jsonb_build_object('removed', true, 'paths', to_jsonb(files));
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call the functions
-- ---------------------------------------------------------------------------

revoke execute on function public.create_journal_entry(date, text)           from public, anon;
revoke execute on function public.save_journal_note(uuid, text, int)         from public, anon;
revoke execute on function public.set_journal_favourite(uuid, boolean)       from public, anon;
revoke execute on function public.set_journal_entry_removal(uuid, boolean)   from public, anon;
grant  execute on function public.create_journal_entry(date, text)           to authenticated;
grant  execute on function public.save_journal_note(uuid, text, int)         to authenticated;
grant  execute on function public.set_journal_favourite(uuid, boolean)       to authenticated;
grant  execute on function public.set_journal_entry_removal(uuid, boolean)   to authenticated;
