-- Tests for migrations/20261128000000_todos_edit_by_adder.sql.
-- The final exception rolls back the people, spaces and to-dos created here.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000002a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000002b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000002c3';
  eve constant uuid := '00000000-0000-4000-8000-0000000002e5';
  instance constant uuid := '00000000-0000-0000-0000-000000000000';
  space_one uuid;
  code text;
  open_id uuid;
  ben_id uuid;
  finished_id uuid;
  binned_id uuid;
  orphan_id uuid;
  prior public.todos;
  stored public.todos;
  bin_stamp timestamptz;
  attempt record;
  actor record;
  n int;
  title_rows int;
  description_rows int;
  date_rows int;
  error_context text;
  passed int := 0;
  failures text[] := '{}';
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values
      (ada, instance, 'authenticated', 'authenticated', 'todo-edit-ada@bababoi-test.invalid', '{"display_name":"Ada"}'),
      (ben, instance, 'authenticated', 'authenticated', 'todo-edit-ben@bababoi-test.invalid', '{"display_name":"Ben"}'),
      (cat, instance, 'authenticated', 'authenticated', 'todo-edit-cat@bababoi-test.invalid', '{"display_name":"Cat"}'),
      (eve, instance, 'authenticated', 'authenticated', 'todo-edit-eve@bababoi-test.invalid', '{"display_name":"Eve"}');

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    space_one := public.create_couple('To-do editing test: Ada and Ben');
    select invite_code into strict code from public.couples where id = space_one;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform public.join_couple(code);
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    perform public.create_couple('To-do editing test: Cat');
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

    -- 1–4. Ada edits her own to-do, then submits its title unchanged.
    insert into public.todos (title) values ('Plan a walk') returning * into stored;
    open_id := stored.id;
    if stored.created_by = ada and stored.edited_at is null then passed := passed + 1;
    else failures := array_append(failures, '1 A newly added to-do should have no edit stamp'); end if;

    update public.todos
    set title = 'Plan a hike', description = 'Choose a trail', due_date = date '2030-05-06', due_precision = 'week'
    where id = open_id;
    get diagnostics n = row_count;
    select * into strict stored from public.todos where id = open_id;
    if n = 1 and stored.title = 'Plan a hike' and stored.description = 'Choose a trail'
       and stored.due_date = date '2030-05-06' and stored.due_precision = 'week'
       and stored.edited_at is not null and stored.updated_by = ada and stored.created_by = ada then
      passed := passed + 1;
    else failures := array_append(failures, '2 Ada should store all four edits and remain the author and updater'); end if;

    prior := stored;
    perform pg_sleep(0.005);  -- Cross a PGlite clock tick so a stale stamp can be detected.
    update public.todos set description = 'Choose a shorter trail' where id = open_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.description = 'Choose a shorter trail' and stored.edited_at > prior.edited_at then
      passed := passed + 1;
    else failures := array_append(failures, '3 Changing only the description should advance the edit stamp'); end if;

    prior := stored;
    update public.todos set title = title where id = open_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.edited_at = prior.edited_at then passed := passed + 1;
    else failures := array_append(failures, '4 Submitting the existing title should preserve the edit stamp'); end if;

    -- 5–7. Neither a no-op nor switching a tick on and off counts as a first edit.
    insert into public.todos (title) values ('Pack lunch') returning id into binned_id;
    update public.todos set title = title where id = binned_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.edited_at is null then passed := passed + 1;
    else failures := array_append(failures, '5 Submitting the original title should leave the edit stamp null'); end if;

    stored := public.set_todo_done(binned_id, true);
    if stored.id = binned_id and stored.marked_done_by = ada and stored.marked_done_at is not null
       and stored.edited_at is null then passed := passed + 1;
    else failures := array_append(failures, '6 Switching on Ada''s tick should leave the edit stamp null'); end if;

    stored := public.set_todo_done(binned_id, false);
    if stored.id = binned_id and stored.marked_done_by is null and stored.marked_done_at is null
       and stored.edited_at is null then passed := passed + 1;
    else failures := array_append(failures, '7 Switching off Ada''s tick should leave the edit stamp null'); end if;

    -- 8–9. A pending tick and an edit each keep the other's timestamp intact.
    select * into strict prior from public.todos where id = open_id;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    stored := public.set_todo_done(open_id, true);
    if stored.marked_done_by = ben and stored.marked_done_at is not null and stored.edited_at = prior.edited_at then
      passed := passed + 1;
    else failures := array_append(failures, '8 Ben''s pending tick should preserve the existing edit stamp'); end if;

    prior := stored;
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    update public.todos set title = 'Walk to the lake' where id = open_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.title = 'Walk to the lake' and stored.marked_done_by = ben
       and stored.marked_done_at = prior.marked_done_at and stored.finished_at is null then passed := passed + 1;
    else failures := array_append(failures, '9 Ada should be able to edit the title while preserving Ben''s tick'); end if;

    -- 10. Ben can make the first edit to a to-do he added.
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    insert into public.todos (title, due_date, due_precision) values ('Buy a map', date '2030-05-06', 'day')
    returning id into ben_id;
    update public.todos set title = 'Borrow a map' where id = ben_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.title = 'Borrow a map' and stored.created_by = ben and stored.updated_by = ben
       and stored.edited_at is not null then passed := passed + 1;
    else failures := array_append(failures, '10 Ben should be able to edit and stamp his own to-do'); end if;

    -- 11–12. Each due field alone must set the first edit stamp.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    insert into public.todos (title, due_date, due_precision) values ('Book tickets', date '2030-05-06', 'day')
    returning id into finished_id;
    update public.todos set due_date = date '2030-05-07' where id = finished_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.due_date = date '2030-05-07' and stored.edited_at is not null then passed := passed + 1;
    else failures := array_append(failures, '11 Changing only the due date should set the first edit stamp'); end if;

    insert into public.todos (title, due_date, due_precision) values ('Choose a route', date '2030-05-06', 'day')
    returning id into orphan_id;
    update public.todos set due_precision = 'month' where id = orphan_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.due_precision = 'month' and stored.edited_at is not null then passed := passed + 1;
    else failures := array_append(failures, '12 Changing only due precision should set the first edit stamp'); end if;

    -- 13. Finish one of Ada's edited to-dos with both ticks.
    select * into strict prior from public.todos where id = finished_id;
    perform public.set_todo_done(finished_id, true);
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    stored := public.set_todo_done(finished_id, true);
    if stored.marked_done_by = ada and stored.agreed_by = ben and stored.finished_at is not null
       and stored.edited_at = prior.edited_at then passed := passed + 1;
    else failures := array_append(failures, '13 Finishing with both ticks should preserve the edit stamp'); end if;

    -- 14. Give the unfinished to-do an edit stamp before putting it into the bin.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    update public.todos set due_date = date '2030-05-06', due_precision = 'day'
    where id = binned_id returning * into prior;
    stored := public.set_todo_removal(binned_id, true);
    bin_stamp := stored.edited_at;
    if stored.id = binned_id and stored.removed_at is not null and stored.finished_at is null
       and bin_stamp = prior.edited_at then passed := passed + 1;
    else failures := array_append(failures, '14 Moving an unfinished to-do to the bin should preserve its edit stamp'); end if;

    -- 15–16. Simulate the author foreign key being cleared when the profile is deleted.
    perform set_config('role', 'none', true);
    update public.todos set created_by = null where id = orphan_id;
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    update public.todos set title = 'Ben chose a route' where id = orphan_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.title = 'Ben chose a route' and stored.created_by is null and stored.updated_by = ben then
      passed := passed + 1;
    else failures := array_append(failures, '15 Ben should be able to edit a to-do whose adder is gone'); end if;

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    update public.todos set title = 'Ada chose a route' where id = orphan_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.title = 'Ada chose a route' and stored.created_by is null and stored.updated_by = ada then
      passed := passed + 1;
    else failures := array_append(failures, '16 Ada should also be able to edit a to-do whose adder is gone'); end if;

    -- 17–23. Each denial must match zero rows on all three writes. Read both snapshots
    -- as the owner so a caller's read policy cannot hide a changed or missing row.
    for attempt in
      select * from (values
        ('17 Ben editing Ada''s open to-do',            ben, open_id),
        ('18 Ada editing Ben''s open to-do',            ada, ben_id),
        ('19 Ada editing her finished to-do',           ada, finished_id),
        ('20 Ada editing her to-do in the bin',         ada, binned_id),
        ('21 Cat editing in another space',             cat, open_id),
        ('22 Eve editing without a space',              eve, open_id),
        ('23 Cat editing another space''s orphan',      cat, orphan_id)
      ) as cases(label, person, todo_id)
    loop
      perform set_config('role', 'none', true);
      select * into strict prior from public.todos where id = attempt.todo_id;
      perform set_config('request.jwt.claims', json_build_object('sub', attempt.person, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      update public.todos set title = 'Rejected title' where id = attempt.todo_id;
      get diagnostics title_rows = row_count;
      update public.todos set description = 'Rejected description' where id = attempt.todo_id;
      get diagnostics description_rows = row_count;
      update public.todos set due_date = date '2030-06-01' where id = attempt.todo_id;
      get diagnostics date_rows = row_count;
      perform set_config('role', 'none', true);
      select * into stored from public.todos where id = attempt.todo_id;
      if title_rows = 0 and description_rows = 0 and date_rows = 0 and stored is not distinct from prior then
        passed := passed + 1;
      else
        failures := array_append(failures, 'Check ' || attempt.label || ' should leave the row unchanged (title/description/date rows: '
                                           || title_rows || '/' || description_rows || '/' || date_rows || ')');
      end if;
    end loop;

    -- 24. ID-filtered updates also use the SELECT policy. Check the UPDATE policy's
    -- own membership condition on both the existing row and the proposed row.
    if exists (
      select 1 from pg_catalog.pg_policies
      where schemaname = 'public' and tablename = 'todos' and cmd = 'UPDATE'
        and qual like '%private.is_couple_member(couple_id)%'
        and with_check like '%private.is_couple_member(couple_id)%'
    ) then passed := passed + 1;
    else failures := array_append(failures, '24 The update policy should check membership in USING and WITH CHECK'); end if;

    -- 25–26. Restoring preserves the stamp. The first subsequent edit advances it.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    stored := public.restore_todo(binned_id);
    if stored.id = binned_id and stored.removed_at is null and stored.edited_at = bin_stamp then
      passed := passed + 1;
    else failures := array_append(failures, '25 Restoring should preserve the edit stamp'); end if;

    perform pg_sleep(0.005);
    update public.todos set title = 'Pack a picnic' where id = binned_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.title = 'Pack a picnic' and stored.edited_at > bin_stamp then passed := passed + 1;
    else failures := array_append(failures, '26 Ada should be able to edit her restored to-do and advance its stamp'); end if;

    -- 27a–b, 28a–b. Even naming edited_at requires a privilege the app does not have.
    for actor in select * from (values ('a Ada', ada), ('b Ben', ben)) as people(label, person)
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', actor.person, 'role', 'authenticated')::text, true);
      begin
        update public.todos set edited_at = clock_timestamp() where id = open_id;
        failures := array_append(failures, '27' || actor.label || ' should get 42501 when updating edited_at');
      exception when insufficient_privilege then passed := passed + 1;
      end;
      begin
        insert into public.todos (title, edited_at) values ('Forged stamp', clock_timestamp());
        failures := array_append(failures, '28' || actor.label || ' should get 42501 when inserting edited_at');
      exception when insufficient_privilege then passed := passed + 1;
      end;
    end loop;

    -- 29. A signed-out visitor has no permission to update even an ordinary title.
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      update public.todos set title = 'Signed-out edit' where id = open_id;
      failures := array_append(failures, '29 A signed-out visitor should get 42501 when updating a title');
    exception when insufficient_privilege then passed := passed + 1;
    end;
  exception when others then
    get stacked diagnostics error_context = pg_exception_context;
    failures := array_append(failures, 'Unexpected SQLSTATE ' || sqlstate || ': ' || sqlerrm || ' (' || error_context || ')');
  end;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI TO-DO EDITING TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI TO-DO EDITING TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
