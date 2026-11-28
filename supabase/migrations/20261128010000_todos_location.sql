-- Bababoi: a location on a to-do
--
-- What changes:
--   * A to-do can say where it happens: a short line of the person's own words ("the sports
--     shop", "Mum's place"). It is plain text. Nothing is looked up on a map.
--   * It follows the same rules as the title and the due date: written when the to-do is added,
--     changed only by the person who added it and only before the to-do is finished, and
--     changing it counts as an edit.

alter table public.todos add column location text not null default '';
alter table public.todos add constraint todos_location_length check (char_length(location) <= 200);

-- The app may write it, on top of the columns it could already write.
grant insert (location), update (location) on public.todos to authenticated;

-- Changing the location is an edit too.
create or replace function private.stamp_todo_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.title is distinct from old.title
     or new.description is distinct from old.description
     or new.due_date is distinct from old.due_date
     or new.due_precision is distinct from old.due_precision
     or new.location is distinct from old.location then
    new.edited_at := clock_timestamp();
  end if;
  return new;
end;
$$;
