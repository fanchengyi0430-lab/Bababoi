-- Bababoi: a project is finished by two ticks and removed by two people
--
-- The projects and project_updates tables already exist (20261127010000). This file adds the
-- two things that take both of you, the same way they do for to-dos and journal entries:
--
--   * Finishing. Each person has their own tick, and only they can switch it on or off. When
--     both ticks are on, the project is finished (status 'completed'). Taking your own tick
--     back reopens it. The app can no longer write the status column itself.
--   * Removing. One person asks, the other agrees, and only then is the project removed for
--     good, together with its updates. The app can no longer delete a project directly.
--
-- A project's two ticks are read this way:
--   finish_asked_by / finish_asked_at     the tick that was switched on first
--   finish_agreed_by / finish_agreed_at   the second person's tick, which finishes the project
--
-- Everything else about a project (its name, its goal, its updates) is unchanged: either of
-- you edits the project, and only the person who posted an update removes it.

-- ---------------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------------

alter table public.projects
  add column finish_asked_by   uuid references public.profiles (id) on delete set null,
  add column finish_asked_at   timestamptz,
  add column finish_agreed_by  uuid references public.profiles (id) on delete set null,
  add column finish_agreed_at  timestamptz,
  add column removal_asked_by  uuid references public.profiles (id) on delete set null,
  add column removal_asked_at  timestamptz;

-- No screen has been able to change a project's status so far. Should one have been changed by
-- hand, it starts again as active: from here on "finished" always means "both ticks are on".
update public.projects set status = 'active' where status <> 'active';

alter table public.projects
  add constraint second_tick_needs_first check (finish_agreed_at is null or finish_asked_at is not null),
  add constraint finished_takes_both_ticks check ((status = 'completed') = (finish_agreed_at is not null));

-- ---------------------------------------------------------------------------
-- The app no longer writes the status or deletes a project itself
-- ---------------------------------------------------------------------------

revoke update (status) on public.projects from authenticated;
revoke delete on public.projects from authenticated;
drop policy if exists "Members remove projects" on public.projects;

-- ---------------------------------------------------------------------------
-- Switch your own "finished" tick on or off
-- ---------------------------------------------------------------------------
--
--   p_finished = true    Switches your tick on. If the other person's tick is already on, the
--                        project is finished. Switching your own tick on twice changes nothing:
--                        one person can never finish a project alone.
--   p_finished = false   Switches your tick off. It never touches the other person's tick. If
--                        the project was finished it is active again, and the other person's
--                        tick stays on, waiting for yours.
create or replace function public.set_project_finished(p_project_id uuid, p_finished boolean)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller   uuid := (select auth.uid());
  project  public.projects;
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  -- Lock the project so two taps cannot interleave.
  select * into project from public.projects where id = p_project_id for update;

  if not found or not private.is_couple_member(project.couple_id) then
    raise exception 'That project could not be found.';
  end if;

  -- Tick off: only your own.
  if not coalesce(p_finished, false) then
    if project.finish_agreed_at is not null and project.finish_agreed_by is not distinct from caller then
      -- Yours was the second tick: the first stays.
      update public.projects
      set finish_agreed_by = null,
          finish_agreed_at = null,
          status = 'active'
      where id = project.id
      returning * into project;
    elsif project.finish_asked_at is not null and project.finish_asked_by is not distinct from caller then
      -- Yours was the first tick: the other person's (if on) becomes the first.
      update public.projects
      set finish_asked_by  = finish_agreed_by,
          finish_asked_at  = finish_agreed_at,
          finish_agreed_by = null,
          finish_agreed_at = null,
          status = 'active'
      where id = project.id
      returning * into project;
    end if;
    return project;
  end if;

  -- Nobody's tick is on yet: yours is the first.
  if project.finish_asked_at is null then
    update public.projects
    set finish_asked_by = caller,
        finish_asked_at = clock_timestamp()
    where id = project.id
    returning * into project;
    return project;
  end if;

  -- Yours is already on (as the first or the second): nothing changes.
  if project.finish_asked_by is not distinct from caller
     or (project.finish_agreed_at is not null and project.finish_agreed_by is not distinct from caller) then
    return project;
  end if;

  -- Both ticks are already on, and neither is yours (only possible in a space of three or
  -- more, which the app does not make): nothing changes.
  if project.finish_agreed_at is not null then
    return project;
  end if;

  -- The other person's tick is on and now yours is too: finished.
  update public.projects
  set finish_agreed_by = caller,
      finish_agreed_at = clock_timestamp(),
      status = 'completed'
  where id = project.id
  returning * into project;

  return project;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ask for a project to be removed, or take your request back
-- ---------------------------------------------------------------------------
--
--   p_remove = true    Records your request. When the other person has already asked, the
--                      project is removed for good, together with its updates.
--                      One person asking twice changes nothing: nobody removes a project alone.
--   p_remove = false   Takes your own request back. It never touches the other person's.
--
-- Returns  { "removed": false, "paths": [] }  while the project still exists, and
--          { "removed": true,  "paths": [...] }  when this call removed it. "paths" are the
-- photo files of its updates in the "couple-media" bucket: the database cannot delete files,
-- so the app that made the call removes them.
create or replace function public.set_project_removal(p_project_id uuid, p_remove boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller   uuid := (select auth.uid());
  project  public.projects;
  files    text[];
begin
  if caller is null then
    raise exception 'You need to be signed in to do that.';
  end if;

  select * into project from public.projects where id = p_project_id for update;

  if not found or not private.is_couple_member(project.couple_id) then
    raise exception 'That project could not be found.';
  end if;

  -- Taking a request back: only your own.
  if not coalesce(p_remove, false) then
    if project.removal_asked_at is not null and project.removal_asked_by is not distinct from caller then
      update public.projects
      set removal_asked_by = null,
          removal_asked_at = null
      where id = project.id;
    end if;
    return jsonb_build_object('removed', false, 'paths', '[]'::jsonb);
  end if;

  -- Nobody has asked yet: yours is the first request.
  if project.removal_asked_at is null then
    update public.projects
    set removal_asked_by = caller,
        removal_asked_at = clock_timestamp()
    where id = project.id;
    return jsonb_build_object('removed', false, 'paths', '[]'::jsonb);
  end if;

  -- You already asked: still waiting for the other person.
  if project.removal_asked_by is not distinct from caller then
    return jsonb_build_object('removed', false, 'paths', '[]'::jsonb);
  end if;

  -- The other person asked and now you have too: gone for good.
  select coalesce(array_agg(u.photo_path order by u.seq), '{}')
  into files
  from public.project_updates u
  where u.project_id = project.id and u.photo_path is not null;

  delete from public.projects where id = project.id;

  return jsonb_build_object('removed', true, 'paths', to_jsonb(files));
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call the functions
-- ---------------------------------------------------------------------------

revoke execute on function public.set_project_finished(uuid, boolean)  from public, anon;
revoke execute on function public.set_project_removal(uuid, boolean)   from public, anon;
grant  execute on function public.set_project_finished(uuid, boolean)  to authenticated;
grant  execute on function public.set_project_removal(uuid, boolean)   to authenticated;
