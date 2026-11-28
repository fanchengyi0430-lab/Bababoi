-- Tests for migrations/20261128030000_projects_together.sql.
-- The final exception rolls back both spaces and every test row.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000005a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000005b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000005c3';
  eve constant uuid := '00000000-0000-4000-8000-0000000005e5';
  instance constant uuid := '00000000-0000-0000-0000-000000000000';
  waiting constant jsonb := '{"removed":false,"paths":[]}';
  tick_fields constant text[] := array['status', 'finish_asked_by', 'finish_asked_at',
                                       'finish_agreed_by', 'finish_agreed_at'];
  audit_fields constant text[] := array['updated_by', 'updated_at'];
  space1 uuid;
  code text;
  target public.projects;
  sibling public.projects;
  sibling_updates public.project_updates[];
  prior public.projects;
  stored public.projects;
  returned public.projects;
  first_path text;
  last_path text;
  response jsonb;
  previous_bitmapscan text;
  step record;
  denied boolean;
  n int;
  written text;
  rejected_constraint text;
  error_context text;
  passed int := 0;
  failures text[] := '{}';
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values
      (ada, instance, 'authenticated', 'authenticated', 'projects-ada@bababoi-test.invalid', '{"display_name":"Ada"}'),
      (ben, instance, 'authenticated', 'authenticated', 'projects-ben@bababoi-test.invalid', '{"display_name":"Ben"}'),
      (cat, instance, 'authenticated', 'authenticated', 'projects-cat@bababoi-test.invalid', '{"display_name":"Cat"}'),
      (eve, instance, 'authenticated', 'authenticated', 'projects-eve@bababoi-test.invalid', '{"display_name":"Eve"}');

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    space1 := public.create_couple('Projects test: Ada and Ben');
    select invite_code into strict code from public.couples where id = space1;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform public.join_couple(code);
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    perform public.create_couple('Projects test: Cat');
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

    -- S1-S3. Check the old delete policy and both API roles' EXECUTE grants.
    if not exists (select from pg_catalog.pg_policies where schemaname = 'public'
                   and tablename = 'projects' and policyname = 'Members remove projects') then passed := passed + 1;
    else failures := array_append(failures, 'S1 Members remove projects policy still exists'); end if;
    for step in select * from (values
      ('S2', 'public.set_project_finished(uuid,boolean)'),
      ('S3', 'public.set_project_removal(uuid,boolean)')
    ) as functions(label, signature)
    loop
      if has_function_privilege('authenticated', step.signature, 'EXECUTE')
         and not has_function_privilege('anon', step.signature, 'EXECUTE') then passed := passed + 1;
      else failures := array_append(failures, 'Check ' || step.label || ' EXECUTE grants for ' || step.signature); end if;
    end loop;

    -- C1. Use a nondefault goal so an accidental reset during a tick is visible.
    insert into public.projects (name, description, metric_name, unit, start_value, target_value, update_mode)
    values ('The long walk', 'Walk together', 'Distance', 'km', 10, 40, 'add') returning * into target;
    if target.couple_id = space1 and target.created_by = ada and target.status = 'active'
       and target.finish_asked_by is null and target.finish_asked_at is null
       and target.finish_agreed_by is null and target.finish_agreed_at is null
       and target.removal_asked_by is null and target.removal_asked_at is null then passed := passed + 1;
    else failures := array_append(failures, 'C1 A new project should be active, with no ticks or removal request'); end if;

    insert into public.projects (name) values ('Keep this project') returning * into sibling;
    insert into public.project_updates (project_id, note, photo_path) values
      (sibling.id, 'Keep our photo', space1 || '/projects/' || sibling.id || '/keep.jpg');
    insert into public.project_updates (project_id, value) values (sibling.id, 25);
    select * into strict sibling from public.projects where id = sibling.id;
    select array_agg(u order by u.seq) into sibling_updates from public.project_updates u where u.project_id = sibling.id;

    first_path := space1 || '/projects/' || target.id || '/z-first.jpg';
    last_path := space1 || '/projects/' || target.id || '/a-last.jpg';
    insert into public.project_updates (project_id, photo_path) values (target.id, first_path);
    perform public.set_project_removal(target.id, true);
    select * into strict prior from public.projects where id = target.id;

    -- F1-F16. Check each returned and stored row, including the original timestamp
    -- of each surviving tick. Only status, ticks and the edit stamp may change.
    for step in
      select * from (values
        ( 1, ada, true,  ada,  null::uuid, 'Ada switches on'),
        ( 2, ada, true,  ada,  null,       'Ada alone switches on again'),
        ( 3, ben, true,  ada,  ben,        'Ben finishes the project'),
        ( 4, ben, true,  ada,  ben,        'Ben repeats his second tick'),
        ( 5, ada, true,  ada,  ben,        'Ada repeats her first tick'),
        ( 6, ben, false, ada,  null,       'Ben takes back his second tick'),
        ( 7, ben, false, ada,  null,       'Ben cannot take back Ada''s tick'),
        ( 8, ben, true,  ada,  ben,        'Ben finishes the project again'),
        ( 9, ada, false, ben,  null,       'Ben keeps his timestamp when Ada takes her tick back'),
        (10, ada, false, ben,  null,       'Ada cannot take back Ben''s tick'),
        (11, ben, false, null, null,       'Ben takes back the last tick'),
        (12, ben, false, null, null,       'Nothing changes with both ticks off'),
        (13, ben, true,  ben,  null,       'Ben ticks first'),
        (14, ada, true,  ben,  ada,        'Ada ticks second'),
        (15, ada, null,  ben,  null,       'Null takes back Ada''s second tick'),
        (16, ben, null,  null, null,       'Null takes back Ben''s first tick')
      ) as ticks(num, person, turn_on, first_by, second_by, label) order by num
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      perform pg_sleep(0.005); -- Separate clock timestamps even on PGlite.
      returned := public.set_project_finished(target.id, step.turn_on);
      select * into strict stored from public.projects where id = target.id;
      if returned is not distinct from stored
         and stored.status = (case when step.second_by is null then 'active' else 'completed' end)
         and stored.finish_asked_by is not distinct from step.first_by
         and stored.finish_agreed_by is not distinct from step.second_by
         and (stored.finish_asked_at is null) = (step.first_by is null)
         and (stored.finish_agreed_at is null) = (step.second_by is null)
         and (case
           when step.first_by = prior.finish_asked_by then stored.finish_asked_at = prior.finish_asked_at
           when step.first_by = prior.finish_agreed_by then stored.finish_asked_at = prior.finish_agreed_at
           else true end)
         and (step.second_by is distinct from prior.finish_agreed_by
              or stored.finish_agreed_at is not distinct from prior.finish_agreed_at)
         and to_jsonb(stored) - tick_fields - audit_fields = to_jsonb(prior) - tick_fields - audit_fields
         and (step.first_by is distinct from prior.finish_asked_by or step.second_by is distinct from prior.finish_agreed_by
              or stored is not distinct from prior)
         and (select p from public.projects p where p.id = sibling.id) is not distinct from sibling then passed := passed + 1;
      else failures := array_append(failures, 'F' || step.num || ' ' || step.label); end if;
      prior := stored;
    end loop;

    -- F17-F19. Read as Ada after each outsider call so RLS cannot hide a change.
    for step in select * from (values
      (17, cat, false, 'Cat cannot start a tick'), (18, cat, true, 'Cat cannot supply a second tick'),
      (19, eve, false, 'Eve cannot tick a project')
    ) as outsiders(num, person, add_first, label) order by num
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      if step.add_first then perform public.set_project_finished(target.id, true); end if;
      select * into strict prior from public.projects where id = target.id;
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      denied := false;
      begin perform public.set_project_finished(target.id, true);
      exception when raise_exception then denied := true; end;
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      if denied and (select p from public.projects p where p.id = target.id) is not distinct from prior then passed := passed + 1;
      else failures := array_append(failures, 'F' || step.num || ' ' || step.label); end if;
    end loop;

    -- F20-F21. Distinguish function-level refusal from lack of EXECUTE.
    begin
      perform public.set_project_finished(gen_random_uuid(), true);
      failures := array_append(failures, 'F20 An unknown project ID should raise for a tick');
    exception when raise_exception then passed := passed + 1; end;
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      perform public.set_project_finished(target.id, true);
      failures := array_append(failures, 'F21 A visitor should get 42501 for a tick');
    exception when insufficient_privilege then passed := passed + 1; end;
    perform set_config('role', 'authenticated', true);

    -- F22-F23. Ben can post progress and Ada can rename a project while it is finished.
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    prior := public.set_project_finished(target.id, true);
    insert into public.project_updates (project_id, value) values (target.id, 5);
    select * into strict stored from public.projects where id = target.id;
    if stored.current_value = 15 and stored.status = 'completed'
       and to_jsonb(stored) - array['current_value', 'progress'] - audit_fields
         = to_jsonb(prior) - array['current_value', 'progress'] - audit_fields then passed := passed + 1;
    else failures := array_append(failures, 'F22 Ben''s progress update should change the value and preserve both ticks'); end if;
    insert into public.project_updates (project_id, photo_path) values (target.id, last_path);
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    insert into public.project_updates (project_id, note) values (target.id, 'Finished together');
    select * into strict prior from public.projects where id = target.id;
    update public.projects set name = 'Our finished walk' where id = target.id returning * into stored;
    if stored.name = 'Our finished walk' and stored.status = 'completed'
       and to_jsonb(stored) - 'name' - audit_fields = to_jsonb(prior) - 'name' - audit_fields then passed := passed + 1;
    else failures := array_append(failures, 'F23 Renaming a finished project should preserve both ticks'); end if;

    -- Edit the earlier photo update as its author. Its new heap tuple follows the later
    -- photo even though its posting sequence is unchanged, exercising the paths ordering.
    update public.project_updates set note = 'At the start' where project_id = target.id and photo_path = first_path;
    perform public.set_project_removal(target.id, false);
    select * into strict prior from public.projects where id = target.id;

    -- R1. Cat cannot start a removal in another space.
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    denied := false;
    begin perform public.set_project_removal(target.id, true);
    exception when raise_exception then denied := true; end;
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    if denied and (select p from public.projects p where p.id = target.id) is not distinct from prior then passed := passed + 1;
    else failures := array_append(failures, 'R1 Cat cannot start a removal request'); end if;

    -- R2-R8. Only the requester can withdraw. Every pending response is empty,
    -- and each transition preserves the finished project's goal, progress and ticks.
    for step in select * from (values
      (2, ada, true,  ada,        'Ada starts a request'),
      (3, ada, true,  ada,        'Ada cannot confirm her own request'),
      (4, ben, false, ada,        'Ben cannot withdraw Ada''s request'),
      (5, ada, false, null::uuid, 'Ada withdraws her own request'),
      (6, ada, true,  ada,        'Ada asks again'),
      (7, ada, null,  null,       'Null withdraws the request'),
      (8, ada, true,  ada,        'Ada asks to remove the finished project')
    ) as requests(num, person, ask, requester, label) order by num
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      perform pg_sleep(0.005);
      response := public.set_project_removal(target.id, step.ask);
      select * into stored from public.projects where id = target.id;
      if response = waiting and stored.id = target.id
         and stored.removal_asked_by is not distinct from step.requester
         and (stored.removal_asked_at is null) = (step.requester is null)
         and (step.requester is distinct from prior.removal_asked_by or stored is not distinct from prior)
         and to_jsonb(stored) - array['removal_asked_by', 'removal_asked_at'] - audit_fields
           = to_jsonb(prior) - array['removal_asked_by', 'removal_asked_at'] - audit_fields then passed := passed + 1;
      else failures := array_append(failures, 'R' || step.num || ' ' || step.label); end if;
      prior := stored;
    end loop;

    -- R9-R10. Neither outsider can be the second person. The pending project must survive.
    for step in select * from (values (9, cat, 'Cat'), (10, eve, 'Eve')) as outsiders(num, person, label)
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      denied := false;
      begin perform public.set_project_removal(target.id, true);
      exception when raise_exception then denied := true; end;
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      if denied and (select p from public.projects p where p.id = target.id) is not distinct from prior then passed := passed + 1;
      else failures := array_append(failures, 'R' || step.num || ' ' || step.label || ' cannot confirm Ada''s removal'); end if;
    end loop;

    -- R11-R12. Anonymous callers and unknown IDs are refused.
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      perform public.set_project_removal(target.id, true);
      failures := array_append(failures, 'R11 A visitor should get 42501 for removal');
    exception when insufficient_privilege then passed := passed + 1; end;
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    begin
      perform public.set_project_removal(gen_random_uuid(), true);
      failures := array_append(failures, 'R12 An unknown project ID should raise for removal');
    exception when raise_exception then passed := passed + 1; end;

    -- R13-R15. Ben confirms. Check the exact paths, the physical cascade and the sibling family.
    -- A bitmap scan can mask a missing ORDER BY by visiting the edited photo at
    -- its original position. Exercise the same result with a different plan.
    previous_bitmapscan := current_setting('enable_bitmapscan');
    perform set_config('enable_bitmapscan', 'off', true);
    response := public.set_project_removal(target.id, true);
    perform set_config('enable_bitmapscan', previous_bitmapscan, true);
    if response = jsonb_build_object('removed', true, 'paths', jsonb_build_array(first_path, last_path)) then passed := passed + 1;
    else failures := array_append(failures, 'R13 Confirmation must return only the two photo paths in posting order'); end if;
    perform set_config('role', 'none', true);
    if not exists (select from public.projects where id = target.id)
       and not exists (select from public.project_updates where project_id = target.id) then passed := passed + 1;
    else failures := array_append(failures, 'R14 The confirmed project and its updates should be gone'); end if;
    if (select p from public.projects p where p.id = sibling.id) is not distinct from sibling
       and (select array_agg(u order by u.seq) from public.project_updates u where u.project_id = sibling.id) = sibling_updates then
      passed := passed + 1;
    else failures := array_append(failures, 'R15 The other project and all its updates should be unchanged'); end if;
    perform set_config('role', 'authenticated', true);

    -- R16-R18. The removed ID is unusable. A project without photos returns an empty list.
    begin
      perform public.set_project_finished(target.id, true);
      failures := array_append(failures, 'R16 A removed ID should raise when setting a tick');
    exception when raise_exception then passed := passed + 1; end;
    begin
      perform public.set_project_removal(target.id, true);
      failures := array_append(failures, 'R17 A removed ID should raise when requesting removal');
    exception when raise_exception then passed := passed + 1; end;
    insert into public.projects (name) values ('No photos') returning * into target;
    insert into public.project_updates (project_id, note) values (target.id, 'Just words');
    perform public.set_project_removal(target.id, true);
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    response := public.set_project_removal(target.id, true);
    if response = '{"removed":true,"paths":[]}'::jsonb and not exists (select from public.projects where id = target.id) then
      passed := passed + 1;
    else failures := array_append(failures, 'R18 Removing a project with no photos should return empty paths'); end if;

    -- W1-W4. Check both the DELETE statement and the grant for each member.
    insert into public.projects (name) values ('Permissions') returning * into target;
    for step in select * from (values (ada, 'W1 Ada', 'W2 Ada'), (ben, 'W3 Ben', 'W4 Ben'))
      as people(person, statement_label, grant_label)
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      begin
        delete from public.projects where id = target.id;
        failures := array_append(failures, 'Check ' || step.statement_label || ' should get 42501 on a direct DELETE');
      exception when insufficient_privilege then passed := passed + 1; end;
      if not has_table_privilege(current_user, 'public.projects', 'DELETE') then passed := passed + 1;
      else failures := array_append(failures, 'Check ' || step.grant_label || ' should have no DELETE grant'); end if;
    end loop;

    -- W5-W14. Each protected column rejects a direct update. Selective INSERT still omits them.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    for step in select * from (values
      ('W5', 'status'), ('W6', 'finish_asked_by'), ('W7', 'finish_asked_at'),
      ('W8', 'finish_agreed_by'), ('W9', 'finish_agreed_at'), ('W10', 'removal_asked_by'), ('W11', 'removal_asked_at')
    ) as columns(label, col)
    loop
      begin
        execute format('update public.projects set %I = %I where id = $1', step.col, step.col) using target.id;
        failures := array_append(failures, 'Check ' || step.label || ' Ada should get 42501 on a direct update of ' || step.col);
      exception when insufficient_privilege then passed := passed + 1; end;
    end loop;
    if not has_column_privilege(current_user, 'public.projects', 'status', 'UPDATE') then passed := passed + 1;
    else failures := array_append(failures, 'W12 Ada should have no status UPDATE grant'); end if;
    begin
      insert into public.projects (name, status) values ('Explicit status', 'active');
      failures := array_append(failures, 'W13 Ada should get 42501 inserting status');
    exception when insufficient_privilege then passed := passed + 1; end;
    begin
      insert into public.projects (name, finish_asked_at) values ('Explicit tick', clock_timestamp());
      failures := array_append(failures, 'W14 Ada should get 42501 inserting finish_asked_at');
    exception when insufficient_privilege then passed := passed + 1; end;

    -- W15-W21. Change each app-editable column independently and read back its value.
    for step in select * from (values
      ('W15', 'name', 'New name'), ('W16', 'description', 'New description'),
      ('W17', 'metric_name', 'Distance'), ('W18', 'unit', 'km'),
      ('W19', 'start_value', '3'), ('W20', 'target_value', '30'), ('W21', 'update_mode', 'add')
    ) as columns(label, col, new_value)
    loop
      execute format('update public.projects set %I = %L where id = $1 returning %I::text', step.col, step.new_value, step.col)
        into written using target.id;
      get diagnostics n = row_count;
      if n = 1 and written = step.new_value then passed := passed + 1;
      else failures := array_append(failures, 'Check ' || step.label || ' Ada should be able to edit ' || step.col); end if;
    end loop;

    -- W22-W24. Isolate each named constraint: the first invalid row has a second
    -- timestamp and completed status, so it satisfies finished_takes_both_ticks.
    perform set_config('role', 'none', true);
    begin
      update public.projects set finish_agreed_at = clock_timestamp(), status = 'completed' where id = target.id;
      failures := array_append(failures, 'W22 A second tick alone should violate second_tick_needs_first');
    exception when check_violation then
      get stacked diagnostics rejected_constraint = constraint_name;
      if rejected_constraint = 'second_tick_needs_first' then passed := passed + 1;
      else failures := array_append(failures, 'W22 Unexpected constraint ' || rejected_constraint); end if;
    end;
    begin
      update public.projects set status = 'completed' where id = target.id;
      failures := array_append(failures, 'W23 Completed without both ticks should violate finished_takes_both_ticks');
    exception when check_violation then
      get stacked diagnostics rejected_constraint = constraint_name;
      if rejected_constraint = 'finished_takes_both_ticks' then passed := passed + 1;
      else failures := array_append(failures, 'W23 Unexpected constraint ' || rejected_constraint); end if;
    end;
    perform set_config('role', 'authenticated', true);
    perform public.set_project_finished(target.id, true);
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform public.set_project_finished(target.id, true);
    perform set_config('role', 'none', true);
    begin
      update public.projects set status = 'active' where id = target.id;
      failures := array_append(failures, 'W24 Active with both ticks should violate finished_takes_both_ticks');
    exception when check_violation then
      get stacked diagnostics rejected_constraint = constraint_name;
      if rejected_constraint = 'finished_takes_both_ticks' then passed := passed + 1;
      else failures := array_append(failures, 'W24 Unexpected constraint ' || rejected_constraint); end if;
    end;
  exception when others then
    get stacked diagnostics error_context = pg_exception_context;
    failures := array_append(failures, 'Unexpected SQLSTATE ' || sqlstate || ': ' || sqlerrm || ' (' || error_context || ')');
  end;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI PROJECTS TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI PROJECTS TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
