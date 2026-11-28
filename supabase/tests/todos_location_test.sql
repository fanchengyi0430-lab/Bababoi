-- Tests for migrations/20261128010000_todos_location.sql.
-- The final exception rolls back the people, spaces and to-dos created here.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000003a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000003b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000003c3';
  instance constant uuid := '00000000-0000-0000-0000-000000000000';
  space_one uuid;
  code text;
  plain_id uuid;
  open_id uuid;
  finished_id uuid;
  binned_id uuid;
  prior public.todos;
  stored public.todos;
  n int;
  seen int;
  error_context text;
  passed int := 0;
  failures text[] := '{}';
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values
      (ada, instance, 'authenticated', 'authenticated', 'todo-location-ada@bababoi-test.invalid', '{"display_name":"Ada"}'),
      (ben, instance, 'authenticated', 'authenticated', 'todo-location-ben@bababoi-test.invalid', '{"display_name":"Ben"}'),
      (cat, instance, 'authenticated', 'authenticated', 'todo-location-cat@bababoi-test.invalid', '{"display_name":"Cat"}');

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    space_one := public.create_couple('To-do location test: Ada and Ben');
    select invite_code into strict code from public.couples where id = space_one;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform public.join_couple(code);
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    perform public.create_couple('To-do location test: Cat');
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

    -- 1. A to-do added without a location has an empty one, not a missing one.
    insert into public.todos (title) values ('Water the plants') returning * into stored;
    plain_id := stored.id;
    if stored.location = '' and stored.edited_at is null then passed := passed + 1;
    else failures := array_append(failures, '1 A to-do added without a location should have an empty location and no edit stamp'); end if;

    -- 2. A to-do can be added with a location, and that is not an edit.
    insert into public.todos (title, location) values ('Buy protein powder', 'The sports shop on Main Street')
    returning * into stored;
    open_id := stored.id;
    if stored.location = 'The sports shop on Main Street' and stored.created_by = ada and stored.edited_at is null then
      passed := passed + 1;
    else failures := array_append(failures, '2 Ada should be able to add a to-do with a location, with no edit stamp'); end if;

    -- 3. Changing only the location is an edit.
    update public.todos set location = 'The big supermarket' where id = open_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.location = 'The big supermarket' and stored.title = 'Buy protein powder'
       and stored.edited_at is not null and stored.updated_by = ada then passed := passed + 1;
    else failures := array_append(failures, '3 Changing only the location should store it and set the edit stamp'); end if;

    -- 4. Sending the same location again is not an edit.
    prior := stored;
    perform pg_sleep(0.005);  -- Cross a clock tick so a re-stamp would be seen.
    update public.todos set location = location where id = open_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.edited_at = prior.edited_at then passed := passed + 1;
    else failures := array_append(failures, '4 Sending the same location should keep the edit stamp as it was'); end if;

    -- 5. Giving a location to a to-do that had none is an edit too.
    update public.todos set location = 'The balcony' where id = plain_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.location = 'The balcony' and stored.edited_at is not null then passed := passed + 1;
    else failures := array_append(failures, '5 Adding a location to a to-do without one should set the first edit stamp'); end if;

    -- 6. And so is clearing it.
    prior := stored;
    perform pg_sleep(0.005);
    update public.todos set location = '' where id = plain_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and stored.location = '' and stored.edited_at > prior.edited_at then passed := passed + 1;
    else failures := array_append(failures, '6 Clearing the location should advance the edit stamp'); end if;

    -- 7–8. The longest location is 200 characters.
    update public.todos set location = repeat('a', 200) where id = plain_id returning * into stored;
    get diagnostics n = row_count;
    if n = 1 and char_length(stored.location) = 200 then passed := passed + 1;
    else failures := array_append(failures, '7 A location of exactly 200 characters should be accepted'); end if;

    begin
      update public.todos set location = repeat('a', 201) where id = plain_id;
      failures := array_append(failures, '8 A location of 201 characters should be refused on update');
    exception when check_violation then passed := passed + 1;
    end;

    -- 9. The same limit holds when a to-do is added.
    begin
      insert into public.todos (title, location) values ('Too far away', repeat('a', 201));
      failures := array_append(failures, '9 A location of 201 characters should be refused when adding');
    exception when check_violation then passed := passed + 1;
    end;

    -- 10. A location is never missing: empty words, not null.
    begin
      update public.todos set location = null where id = plain_id;
      failures := array_append(failures, '10 A null location should be refused');
    exception when not_null_violation then passed := passed + 1;
    end;

    -- 11. Ben did not add this to-do, so he cannot change where it happens.
    perform set_config('role', 'none', true);
    select * into strict prior from public.todos where id = open_id;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    update public.todos set location = 'Somewhere Ben chose' where id = open_id;
    get diagnostics n = row_count;
    perform set_config('role', 'none', true);
    select * into strict stored from public.todos where id = open_id;
    if n = 0 and stored is not distinct from prior then passed := passed + 1;
    else failures := array_append(failures, '11 Ben should not be able to change the location of Ada''s to-do'); end if;

    -- 12. Ben can see the location Ada wrote, and can set one on a to-do of his own.
    perform set_config('role', 'authenticated', true);
    select count(*) into n from public.todos where id = open_id and location = 'The big supermarket';
    insert into public.todos (title, location) values ('Pick up the cake', 'The bakery on 5th') returning * into stored;
    if n = 1 and stored.created_by = ben and stored.location = 'The bakery on 5th' then passed := passed + 1;
    else failures := array_append(failures, '12 Ben should see Ada''s location and add a to-do with his own'); end if;

    -- 13. Someone in another space sees nothing and changes nothing.
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    select count(*) into seen from public.todos where id = open_id;
    update public.todos set location = 'Somewhere Cat chose' where id = open_id;
    get diagnostics n = row_count;
    perform set_config('role', 'none', true);
    select * into strict stored from public.todos where id = open_id;
    if seen = 0 and n = 0 and stored is not distinct from prior then passed := passed + 1;
    else failures := array_append(failures, '13 Cat, in another space, should not be able to change the location'); end if;

    -- 14–15. Finishing keeps the location, and a finished to-do's location is final.
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    insert into public.todos (title, location) values ('Send the cards', 'The post office') returning id into finished_id;
    perform public.set_todo_done(finished_id, true);
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    stored := public.set_todo_done(finished_id, true);
    if stored.finished_at is not null and stored.location = 'The post office' and stored.edited_at is null then
      passed := passed + 1;
    else failures := array_append(failures, '14 Finishing should keep the location and add no edit stamp'); end if;

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    update public.todos set location = 'A different post office' where id = finished_id;
    get diagnostics n = row_count;
    select * into strict stored from public.todos where id = finished_id;
    if n = 0 and stored.location = 'The post office' then passed := passed + 1;
    else failures := array_append(failures, '15 Ada should not be able to change the location of a finished to-do'); end if;

    -- 16–18. The recycle bin keeps the location, it cannot be changed in there, and it comes back on restore.
    insert into public.todos (title, location) values ('Buy broccoli', 'The market') returning id into binned_id;
    stored := public.set_todo_removal(binned_id, true);
    if stored.removed_at is not null and stored.location = 'The market' then passed := passed + 1;
    else failures := array_append(failures, '16 Moving a to-do to the bin should keep its location'); end if;

    update public.todos set location = 'Another market' where id = binned_id;
    get diagnostics n = row_count;
    select * into strict stored from public.todos where id = binned_id;
    if n = 0 and stored.location = 'The market' then passed := passed + 1;
    else failures := array_append(failures, '17 Ada should not be able to change the location of a to-do in the bin'); end if;

    stored := public.restore_todo(binned_id);
    if stored.removed_at is null and stored.location = 'The market' and stored.edited_at is null then
      passed := passed + 1;
    else failures := array_append(failures, '18 Restoring should bring the location back, with no edit stamp'); end if;

    -- 19. A signed-out visitor has no permission to write a location at all. (No "where": naming
    -- another column there would be refused for its own reason and hide a wrong grant on this one.)
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      update public.todos set location = 'Signed-out location';
      failures := array_append(failures, '19 A signed-out visitor should get 42501 when writing a location');
    exception when insufficient_privilege then passed := passed + 1;
    end;

    -- 20. The grants themselves: signed-in people may write the location, signed-out visitors may not.
    perform set_config('role', 'none', true);
    if has_column_privilege('authenticated', 'public.todos', 'location', 'INSERT')
       and has_column_privilege('authenticated', 'public.todos', 'location', 'UPDATE')
       and not has_column_privilege('anon', 'public.todos', 'location', 'INSERT')
       and not has_column_privilege('anon', 'public.todos', 'location', 'UPDATE') then passed := passed + 1;
    else failures := array_append(failures, '20 Only signed-in people should hold the right to write a location'); end if;
  exception when others then
    get stacked diagnostics error_context = pg_exception_context;
    failures := array_append(failures, 'Unexpected SQLSTATE ' || sqlstate || ': ' || sqlerrm || ' (' || error_context || ')');
  end;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI TO-DO LOCATION TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI TO-DO LOCATION TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
