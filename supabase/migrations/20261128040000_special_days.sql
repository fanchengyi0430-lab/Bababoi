-- Bababoi: special days on the calendar (birthdays, anniversaries and other days of your own).
--
-- A special day comes round every year on the same month and day. It can carry the year it
-- began (a birth year, the year you got together), which lets the app say "turns 28" or
-- "3 years"; the app then shows it from that year on.
--
-- Either of you can add, change and remove a special day: it is a mark on the shared calendar,
-- quick to put back, so it does not take both of you the way removing an entry does.
--
-- US holidays are worked out by the app from the calendar; they are not stored here.

create table public.special_days (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null default private.my_couple_id() references public.couples (id) on delete cascade,
  -- At least one character that is not a space, a tab or a line break.
  name        text not null check (char_length(name) between 1 and 60 and name ~ '\S'),
  -- Decides the little picture beside it and the wording ("turns 28" for a birthday).
  kind        text not null default 'other' check (kind in ('birthday', 'anniversary', 'other')),
  month       smallint not null check (month between 1 and 12),
  day         smallint not null,
  -- The year it began, if you want to say.
  since_year  smallint check (since_year between 1900 and 2200),
  created_by  uuid references public.profiles (id) on delete set null,
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- A real day of that month. 29 February is allowed; in a year without one the app shows it on the 28th.
  constraint real_day_of_month check (
    day between 1 and case when month = 2 then 29 when month in (4, 6, 9, 11) then 30 else 31 end
  )
);

create index special_days_by_space on public.special_days (couple_id, month, day);

create trigger special_days_stamp_insert before insert on public.special_days
  for each row execute function private.stamp_created_and_updated();
create trigger special_days_stamp_update before update on public.special_days
  for each row execute function private.stamp_updated();

-- ---------------------------------------------------------------------------
-- Privileges: nothing by default, then exactly the columns the app writes
-- ---------------------------------------------------------------------------

revoke all on public.special_days from anon, authenticated;

grant select, delete on public.special_days to authenticated;
grant insert (name, kind, month, day, since_year),
      update (name, kind, month, day, since_year)
  on public.special_days to authenticated;

-- ---------------------------------------------------------------------------
-- Access rules: the two of you, and nobody else
-- ---------------------------------------------------------------------------

alter table public.special_days enable row level security;

create policy "Members read special days"   on public.special_days for select to authenticated using (private.is_couple_member(couple_id));
create policy "Members add special days"    on public.special_days for insert to authenticated with check (private.is_couple_member(couple_id));
create policy "Members edit special days"   on public.special_days for update to authenticated using (private.is_couple_member(couple_id)) with check (private.is_couple_member(couple_id));
create policy "Members remove special days" on public.special_days for delete to authenticated using (private.is_couple_member(couple_id));

-- ---------------------------------------------------------------------------
-- Live sync: let the app hear about changes as they happen
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'special_days'
     ) then
    alter publication supabase_realtime add table public.special_days;
  end if;
end;
$$;
