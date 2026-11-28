-- Bababoi: editing a to-do
--
-- What changes:
--   * Only the person who added a to-do can change its words or its due date, and only while
--     it is still on the to-do page: not once it is finished, and not while it is in a recycle
--     bin. (Before, either of you could, at any time.)
--   * Each to-do remembers when its words or due date were last changed, so the other person
--     can see that what they are looking at (or have ticked) was edited afterwards.
--
-- Ticks are not touched by an edit, and switching a tick is not an edit.

-- ---------------------------------------------------------------------------
-- When the words or the due date were last changed. Empty if they never were.
-- ---------------------------------------------------------------------------

alter table public.todos add column edited_at timestamptz;

create or replace function private.stamp_todo_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.title is distinct from old.title
     or new.description is distinct from old.description
     or new.due_date is distinct from old.due_date
     or new.due_precision is distinct from old.due_precision then
    new.edited_at := clock_timestamp();
  end if;
  return new;
end;
$$;

create trigger todos_stamp_edit before update on public.todos
  for each row execute function private.stamp_todo_edit();

-- ---------------------------------------------------------------------------
-- Who may edit
-- ---------------------------------------------------------------------------
--
-- The app can still only write the title, description and due date (see the column grants in
-- the earlier to-do migration); this decides which rows it may write them on.
-- If the person who added a to-do is no longer in the app at all, either of you may edit it.

drop policy if exists "Members edit to-dos" on public.todos;

create policy "Adders edit their unfinished to-dos" on public.todos
  for update to authenticated
  using (
    private.is_couple_member(couple_id)
    and (created_by is null or created_by = (select auth.uid()))
    and finished_at is null
    and removed_at is null
  )
  with check (
    private.is_couple_member(couple_id)
    and (created_by is null or created_by = (select auth.uid()))
    and finished_at is null
    and removed_at is null
  );
