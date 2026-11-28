-- Tests for migrations/20261127020000_todos_agreement_comments.sql
-- and migrations/20261127030000_todos_two_ticks_recycle_bins.sql.
--
-- Safe to run against the live database as the table owner. The five test people
-- and their two spaces are temporary. This block always ends by raising an error
-- with its results, so PostgreSQL rolls back every row created by the test.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000001a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000001b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000001c3';
  dan constant uuid := '00000000-0000-4000-8000-0000000001d4';
  eve constant uuid := '00000000-0000-4000-8000-0000000001e5';
  instance constant uuid := '00000000-0000-0000-0000-000000000000';
  utc_today date := (clock_timestamp() at time zone 'utc')::date;
  space_one uuid;
  space_two uuid;
  code text;
  solo_id uuid;
  finished_id uuid;
  reverse_id uuid;
  open_id uuid;
  removal_id uuid;
  missing_id uuid := gen_random_uuid();
  day_id uuid;
  todo public.todos;
  stored public.todos;
  prior public.todos;
  open_before public.todos;
  finished_before public.todos;
  ada_comment public.todo_comments;
  ben_comment public.todo_comments;
  comment_ids uuid[];
  check_case record;
  actor uuid;
  col text;
  n int;
  raised boolean;
  passed int := 0;
  failures text[] := '{}';
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values
    (ada, instance, 'authenticated', 'authenticated', 'todo-ada@bababoi-test.invalid', '{"display_name":"Ada"}'),
    (ben, instance, 'authenticated', 'authenticated', 'todo-ben@bababoi-test.invalid', '{"display_name":"Ben"}'),
    (cat, instance, 'authenticated', 'authenticated', 'todo-cat@bababoi-test.invalid', '{"display_name":"Cat"}'),
    (dan, instance, 'authenticated', 'authenticated', 'todo-dan@bababoi-test.invalid', '{"display_name":"Dan"}'),
    (eve, instance, 'authenticated', 'authenticated', 'todo-eve@bababoi-test.invalid', '{"display_name":"Eve"}');

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  space_one := public.create_couple('To-do test: Ada and Ben');
  select invite_code into strict code from public.couples where id = space_one;

  -- 1a-b. Even before Ben joins, Ada can switch on only her own tick.
  insert into public.todos (title) values ('Before Ben joins') returning id into solo_id;
  todo := public.set_todo_done(solo_id, true, utc_today);
  select * into stored from public.todos where id = solo_id;
  if todo.id = solo_id and stored is not distinct from todo
     and todo.finished_at is null and not todo.is_finished
     and todo.marked_done_by = ada and todo.marked_done_at is not null
     and todo.agreed_by is null and todo.journal_date is null then
    passed := passed + 1;
  else
    failures := array_append(failures, '1a Ada alone should have one pending tick and no journal entry');
  end if;
  prior := stored;
  todo := public.set_todo_done(solo_id, true, utc_today);
  select * into stored from public.todos where id = solo_id;
  if todo.id = solo_id and not todo.is_finished and todo is not distinct from prior and stored is not distinct from prior then
    passed := passed + 1;
  else
    failures := array_append(failures, '1b Ada repeating her tick while alone should leave the pending row unchanged');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  perform public.join_couple(code);
  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
  space_two := public.create_couple('To-do test: Cat and Dan');
  select invite_code into strict code from public.couples where id = space_two;
  perform set_config('request.jwt.claims', json_build_object('sub', dan, 'role', 'authenticated')::text, true);
  perform public.join_couple(code);

  -- ===== Adding and editing =====
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 2. A title alone creates an open, undated to-do in Ada's space.
  insert into public.todos (title) values ('Book a table') returning * into todo;
  finished_id := todo.id;  -- Ada and Ben will finish this one in check 13.
  prior := todo;
  if todo.id is not null and todo.created_by = ada and todo.updated_by = ada and todo.couple_id = space_one
     and todo.description = '' and todo.due_precision = 'none' and todo.due_date is null
     and todo.marked_done_by is null and todo.marked_done_at is null and todo.agreed_by is null
     and todo.finished_at is null and todo.journal_date is null and not todo.is_finished
     and todo.removed_at is null and todo.removed_by is null and todo.removal_asked_at is null and todo.removal_asked_by is null
     and todo.created_at is not null then
    passed := passed + 1;
  else
    failures := array_append(failures, '2 A title alone supplies the open state, author, space and date defaults');
  end if;

  -- 3a. A description and week-precision due date are stored together.
  insert into public.todos (title, description, due_date, due_precision)
  values ('Choose a day', 'Any day that week', utc_today, 'week') returning * into todo;
  if todo.title = 'Choose a day' and todo.description = 'Any day that week'
     and todo.due_date = utc_today and todo.due_precision = 'week' then
    passed := passed + 1;
  else
    failures := array_append(failures, '3a A week-precision due date and description are stored');
  end if;

  -- 3b. Both text fields accept and preserve their exact upper limits.
  begin
    insert into public.todos (title, description) values (repeat('t', 200), repeat('d', 4000)) returning * into todo;
    if todo.title = repeat('t', 200) and todo.description = repeat('d', 4000) then
      passed := passed + 1;
    else
      failures := array_append(failures, '3b A 200-character title and 4000-character description are preserved');
    end if;
  exception when others then
    failures := array_append(failures, format('3b A 200-character title and 4000-character description should fit (got %s: %s)', sqlstate, sqlerrm));
  end;

  -- 3c-e. Reject text outside its limits. 4a-c. Reject inconsistent dates or an unknown precision.
  for check_case in
    select * from (values
      ('3c A 4001-character description', 'Room', repeat('d', 4001), null::date, 'none'),
      ('3d An empty title', '', '', null, 'none'),
      ('3e A 201-character title', repeat('t', 201), '', null, 'none'),
      ('4a A day without a date', 'Room', '', null, 'day'),
      ('4b A date with precision none', 'Room', '', utc_today, 'none'),
      ('4c An unknown precision', 'Room', '', utc_today, 'year')
    ) as cases(label, title, description, due_date, precision)
  loop
    raised := false;
    begin
      insert into public.todos (title, description, due_date, due_precision)
      values (check_case.title, check_case.description, check_case.due_date, check_case.precision);
      failures := array_append(failures, check_case.label || ' should be refused');
    exception
      when check_violation then raised := true;
      when others then failures := array_append(failures, format('%s raised %s: %s', check_case.label, sqlstate, sqlerrm));
    end;
    if raised then passed := passed + 1; end if;
  end loop;

  -- 4d-e. Month and day each accept a real date.
  for check_case in select * from (values ('4d', 'month'), ('4e', 'day')) as cases(label, precision)
  loop
    insert into public.todos (title, due_date, due_precision)
    values ('Plan a visit', utc_today, check_case.precision) returning * into todo;
    if todo.due_date = utc_today and todo.due_precision = check_case.precision then
      passed := passed + 1;
    else
      failures := array_append(failures, format('%s A date with precision %s should be stored', check_case.label, check_case.precision));
    end if;
  end loop;

  -- 5. Naming any protected column on insert is refused, even with DEFAULT as its value.
  foreach col in array array['couple_id', 'created_by', 'marked_done_by', 'marked_done_at',
                             'agreed_by', 'finished_at', 'journal_date', 'is_finished',
                             'removed_at', 'removed_by', 'removal_asked_by', 'removal_asked_at']
  loop
    raised := false;
    begin
      execute format('insert into public.todos (title, %I) values (''Protected column'', default)', col);
      failures := array_append(failures, format('5 Ada was allowed to name %s on insert', col));
    exception
      when insufficient_privilege then raised := true;
      when others then failures := array_append(failures, format('5 Inserting %s raised %s: %s', col, sqlstate, sqlerrm));
    end;
    if raised then passed := passed + 1; end if;
  end loop;

  -- 6. Old clients naming any of the three removed columns get an undefined-column error.
  foreach col in array array['url', 'notes', 'is_done']
  loop
    raised := false;
    begin
      execute format('insert into public.todos (title, %I) values (''Legacy column'', default)', col);
      failures := array_append(failures, format('6 The old column %s still accepts inserts', col));
    exception
      when undefined_column then raised := true;
      when others then failures := array_append(failures, format('6 Naming the old column %s raised %s: %s', col, sqlstate, sqlerrm));
    end;
    if raised then passed := passed + 1; end if;
  end loop;

  -- 7. Ada can edit her own to-do. The new words and date carry her edit stamp.
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  update public.todos set title = 'Book dinner', description = 'Table for two', due_date = utc_today, due_precision = 'day'
  where id = finished_id returning * into todo;
  get diagnostics n = row_count;
  if n = 1 and todo.title = 'Book dinner' and todo.description = 'Table for two'
     and todo.due_date = utc_today and todo.due_precision = 'day' and todo.created_by = ada
     and todo.updated_by = ada and todo.updated_at > prior.updated_at then
    passed := passed + 1;
  else
    failures := array_append(failures, '7 Ada edits her own to-do and advances its edit stamp');
  end if;

  -- 8. Neither member can update any protected column directly. DEFAULT is legal
  -- even for a generated column, so PostgreSQL must reject the column privilege itself.
  foreach actor in array array[ada, ben] loop
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    foreach col in array array['marked_done_by', 'marked_done_at', 'agreed_by', 'finished_at',
                               'journal_date', 'is_finished', 'created_by', 'couple_id',
                               'removed_at', 'removed_by', 'removal_asked_by', 'removal_asked_at']
    loop
      raised := false;
      begin
        execute format('update public.todos set %I = default where id = $1', col) using finished_id;
        failures := array_append(failures, format('8 %s was allowed to update %s directly', case when actor = ada then 'Ada' else 'Ben' end, col));
      exception
        when insufficient_privilege then raised := true;
        when others then failures := array_append(failures, format('8 Direct update of %s raised %s: %s', col, sqlstate, sqlerrm));
      end;
      if raised then passed := passed + 1; end if;
    end loop;
  end loop;

  -- ===== Agreeing that a to-do is done =====
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 9a. The first tick returns a pending to-do with Ada's name and time.
  todo := public.set_todo_done(finished_id, true, utc_today);
  if todo.id = finished_id and todo.marked_done_by = ada and todo.marked_done_at is not null
     and todo.finished_at is null and not todo.is_finished and todo.journal_date is null and todo.agreed_by is null then
    passed := passed + 1;
  else
    failures := array_append(failures, '9a Ada''s first tick returns a pending to-do');
  end if;

  -- 9b. The stored row matches the row returned by the first tick.
  select * into stored from public.todos where id = finished_id;
  if stored.id = finished_id and stored is not distinct from todo then passed := passed + 1;
  else failures := array_append(failures, '9b The first tick returns exactly the stored row'); end if;

  -- 10. Repeating her own tick changes nothing, including its original time.
  prior := stored;
  todo := public.set_todo_done(finished_id, true, utc_today);
  select * into stored from public.todos where id = finished_id;
  if not todo.is_finished and todo.marked_done_by = ada and todo.marked_done_at is not null
     and todo is not distinct from prior and stored is not distinct from prior then
    passed := passed + 1;
  else
    failures := array_append(failures, '10 Ada repeating her tick leaves the pending row unchanged');
  end if;

  -- 11. Ada takes back her own tick.
  begin
    todo := public.set_todo_done(finished_id, false, utc_today);
    select * into stored from public.todos where id = finished_id;
    if stored.id = finished_id and stored is not distinct from todo
       and stored.marked_done_by is null and stored.marked_done_at is null and not stored.is_finished
       and stored.finished_at is null and stored.agreed_by is null and stored.journal_date is null then
      passed := passed + 1;
    else
      failures := array_append(failures, '11 Ada can take back her tick and reopen the to-do');
    end if;
  exception when others then
    failures := array_append(failures, format('11 Ada taking back her tick raised %s: %s', sqlstate, sqlerrm));
  end;

  -- 12. Ben switching off his own tick leaves Ada's tick and its time intact.
  prior := public.set_todo_done(finished_id, true, utc_today);
  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  begin
    todo := public.set_todo_done(finished_id, false, utc_today);
    select * into stored from public.todos where id = finished_id;
    if stored.id = finished_id and stored is not distinct from todo and stored is not distinct from prior
       and stored.marked_done_by = ada and stored.marked_done_at = prior.marked_done_at and not stored.is_finished then
      passed := passed + 1;
    else
      failures := array_append(failures, '12 Ben switching off his tick should leave Ada''s pending tick unchanged');
    end if;
  exception when others then
    failures := array_append(failures, format('12 Ben switching off his tick raised %s: %s', sqlstate, sqlerrm));
  end;

  -- 13. Ada marks it again and Ben agrees. Both names and the first tick's time survive.
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  prior := public.set_todo_done(finished_id, true, utc_today);
  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  todo := public.set_todo_done(finished_id, true, utc_today);
  select * into stored from public.todos where id = finished_id;
  if stored.id = finished_id and stored is not distinct from todo and stored.is_finished
     and stored.marked_done_by = ada and stored.agreed_by = ben and stored.marked_done_at = prior.marked_done_at
     and stored.finished_at >= stored.marked_done_at and stored.journal_date = utc_today then
    passed := passed + 1;
  else
    failures := array_append(failures, '13 Ben agreeing with Ada finishes and dates the to-do with both names');
  end if;

  -- 14a-c. For each member, true preserves the entire finished row, false is refused,
  -- and a fresh read after the refusal shows the same finished row.
  prior := stored;
  for check_case in select * from (values ('Ada', ada), ('Ben', ben)) as people(name, person)
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', check_case.person, 'role', 'authenticated')::text, true);
    todo := public.set_todo_done(finished_id, true);
    select * into stored from public.todos where id = finished_id;
    if todo.is_finished and todo is not distinct from prior and stored is not distinct from prior then
      passed := passed + 1;
    else
      failures := array_append(failures, format('14a %s ticking a finished to-do should leave it unchanged', check_case.name));
    end if;

    raised := false;
    begin perform public.set_todo_done(finished_id, false);
    exception when others then raised := true;
    end;
    if raised then passed := passed + 1;
    else failures := array_append(failures, format('14b %s was allowed to clear a finished to-do', check_case.name)); end if;

    select * into stored from public.todos where id = finished_id;
    if stored.is_finished and stored is not distinct from prior then passed := passed + 1;
    else failures := array_append(failures, format('14c The finished row changed after %s tried to clear it', check_case.name)); end if;
  end loop;

  -- 15. Ben can mark first and Ada can agree.
  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  insert into public.todos (title) values ('Ben ticks first') returning id into reverse_id;
  perform public.set_todo_done(reverse_id, true, utc_today);
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  todo := public.set_todo_done(reverse_id, true, utc_today);
  select * into stored from public.todos where id = reverse_id;
  if stored.is_finished and stored.marked_done_by = ben and stored.agreed_by = ada and stored is not distinct from todo then
    passed := passed + 1;
  else
    failures := array_append(failures, '15 Ben marks first and Ada finishes the to-do');
  end if;

  -- 16a-e. The agreeing member supplies the journal day. Use a new to-do for each date.
  for check_case in
    select * from (values ('16a Yesterday', -1, -1), ('16b Tomorrow', 1, 1), ('16c Five days ahead', 5, 0),
                          ('16d Five days ago', -5, 0), ('16e A null date', null, 0)) as dates(label, supplied, expected)
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    insert into public.todos (title) values (check_case.label) returning id into day_id;
    perform public.set_todo_done(day_id, true);
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    utc_today := (clock_timestamp() at time zone 'utc')::date;
    todo := public.set_todo_done(day_id, true, utc_today + check_case.supplied);
    select * into stored from public.todos where id = day_id;
    if todo.is_finished and todo.marked_done_by = ada and todo.agreed_by = ben
       and stored is not distinct from todo and stored.journal_date = utc_today + check_case.expected then
      passed := passed + 1;
    else
      failures := array_append(failures, format('%s should file the to-do on %s (got %s)',
                                               check_case.label, utc_today + check_case.expected, stored.journal_date));
    end if;
  end loop;

  -- ===== Isolation and removal =====
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  insert into public.todos (title) values ('For comments') returning id into open_id;
  select * into strict prior from public.todos where id = open_id;

  -- 17a. A member cannot tick an unknown id.
  raised := false;
  begin perform public.set_todo_done(missing_id, true, utc_today);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '17a Ticking a missing to-do should be refused'); end if;

  -- 17b. Cat cannot tick a to-do belonging to the other space.
  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
  raised := false;
  begin perform public.set_todo_done(open_id, true, utc_today);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1;
  else failures := array_append(failures, '17b Cat was allowed to tick a to-do belonging to Ada and Ben'); end if;

  -- 17c. Ada reads the row independently after Cat's attempt.
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  select * into stored from public.todos where id = open_id;
  if stored.id = open_id and stored is not distinct from prior then passed := passed + 1;
  else failures := array_append(failures, '17c The open to-do changed after Cat tried to tick it'); end if;

  -- 17d. Eve has an account but no space.
  perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);
  raised := false;
  begin perform public.set_todo_done(open_id, true, utc_today);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '17d Eve was allowed to tick a to-do without a space'); end if;

  -- 17e. A visitor lacks EXECUTE itself, before the function can check the caller.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  raised := false;
  begin
    perform public.set_todo_done(open_id, true, utc_today);
    failures := array_append(failures, '17e A signed-out visitor was allowed to call set_todo_done');
  exception
    when insufficient_privilege then raised := true;
    when others then failures := array_append(failures, format('17e Visitor calling set_todo_done should raise 42501 (got %s: %s)', sqlstate, sqlerrm));
  end;
  if raised then passed := passed + 1; end if;

  -- 17f-g. A visitor must be stopped by EXECUTE privileges on both bin functions.
  begin
    perform public.set_todo_removal(open_id, true);
    failures := array_append(failures, '17f A visitor could call set_todo_removal');
  exception
    when insufficient_privilege then passed := passed + 1;
    when others then failures := array_append(failures, format('17f Visitor calling set_todo_removal should raise 42501 (got %s: %s)', sqlstate, sqlerrm));
  end;
  begin
    perform public.restore_todo(open_id);
    failures := array_append(failures, '17g A visitor could call restore_todo');
  exception
    when insufficient_privilege then passed := passed + 1;
    when others then failures := array_append(failures, format('17g Visitor calling restore_todo should raise 42501 (got %s: %s)', sqlstate, sqlerrm));
  end;

  -- 17h-j. A member cannot remove or restore an unknown id, or trim a bin directly.
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform public.set_todo_removal(missing_id, true);
    failures := array_append(failures, '17h Removing an unknown to-do should be refused');
  exception when raise_exception then passed := passed + 1;
  end;
  begin
    perform public.restore_todo(missing_id);
    failures := array_append(failures, '17i Restoring an unknown to-do should be refused');
  exception when raise_exception then passed := passed + 1;
  end;
  begin
    perform private.trim_todo_bin(space_one, false);
    failures := array_append(failures, '17j A member could call trim_todo_bin directly');
  exception
    when insufficient_privilege then passed := passed + 1;
    when others then failures := array_append(failures, format('17j Member calling trim_todo_bin should raise 42501 (got %s: %s)', sqlstate, sqlerrm));
  end;

  -- 18a-c. RLS hides space one's to-dos from Cat. Direct DELETE lacks the table privilege.
  insert into public.todos (title) values ('Direct delete on an open to-do') returning * into prior;
  removal_id := prior.id;
  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
  select count(*) into n from public.todos where couple_id = space_one;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('18a Cat sees %s to-dos belonging to Ada and Ben', n)); end if;
  update public.todos set title = 'Changed by Cat' where id = removal_id;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('18b Cat updated %s to-dos in the other space', n)); end if;
  begin
    delete from public.todos where id = removal_id;
    failures := array_append(failures, '18c Cat was allowed to issue a direct delete in the other space');
  exception
    when insufficient_privilege then passed := passed + 1;
    when others then failures := array_append(failures, format('18c Cat deleting directly raised %s: %s', sqlstate, sqlerrm));
  end;

  -- 18d. Eve cannot create a to-do without belonging to a space.
  perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);
  raised := false;
  begin insert into public.todos (title) values ('No space');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '18d Eve inserted a to-do without a space'); end if;

  -- 18e. A signed-out visitor cannot read to-dos.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  raised := false;
  begin select count(*) into n from public.todos where id = open_id;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '18e A signed-out visitor was allowed to read to-dos'); end if;

  -- 19a-d. Members cannot directly delete their own or their partner's open or finished to-dos.
  perform set_config('role', 'authenticated', true);
  for check_case in
    select * from (values ('19a Ben deleting Ada''s open to-do', ben, removal_id),
                          ('19b Ada deleting her open to-do', ada, removal_id),
                          ('19c Ada deleting Ben''s finished to-do', ada, reverse_id),
                          ('19d Ben deleting his finished to-do', ben, reverse_id)) as cases(label, person, todo_id)
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', check_case.person, 'role', 'authenticated')::text, true);
    begin
      delete from public.todos where id = check_case.todo_id;
      failures := array_append(failures, check_case.label || ' directly should be refused');
    exception
      when insufficient_privilege then passed := passed + 1;
      when others then failures := array_append(failures, format('%s raised %s: %s', check_case.label, sqlstate, sqlerrm));
    end;
  end loop;

  -- 19e. Check as the owner after all the update and delete attempts.
  perform set_config('role', 'none', true);
  select * into stored from public.todos where id = removal_id;
  if stored.id = removal_id and stored is not distinct from prior
     and exists (select 1 from public.todos where id = reverse_id and is_finished) then
    passed := passed + 1;
  else
    failures := array_append(failures, '19e The owner should still see Ada''s original open to-do and Ben''s finished to-do');
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- 19f-k. Both members must ask to remove a finished to-do. Restore it between the two orders.
  select * into strict finished_before from public.todos where id = finished_id;
  for check_case in
    select * from (values ('Ada', ada, ben), ('Ben', ben, ada)) as cases(name, first_member, second_member)
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', check_case.first_member, 'role', 'authenticated')::text, true);
    todo := public.set_todo_removal(finished_id, true);
    select * into stored from public.todos where id = finished_id;
    if stored.id = finished_id and stored is not distinct from todo and stored.is_finished
       and stored.removal_asked_by = check_case.first_member and stored.removal_asked_at is not null
       and stored.removed_at is null and stored.removed_by is null then
      passed := passed + 1;
    else
      failures := array_append(failures, format('19f %s asking first should record one dated request', check_case.name));
    end if;

    prior := stored;
    todo := public.set_todo_removal(finished_id, true);
    select * into stored from public.todos where id = finished_id;
    if todo.id = finished_id and todo.removed_at is null and todo is not distinct from prior and stored is not distinct from prior then
      passed := passed + 1;
    else
      failures := array_append(failures, format('19g %s repeating the first request should change nothing', check_case.name));
    end if;

    perform set_config('request.jwt.claims', json_build_object('sub', check_case.second_member, 'role', 'authenticated')::text, true);
    todo := public.set_todo_removal(finished_id, false);
    select * into stored from public.todos where id = finished_id;
    if todo.id = finished_id and todo is not distinct from prior and stored is not distinct from prior then
      passed := passed + 1;
    else
      failures := array_append(failures, format('19h The other member should leave %s''s request intact when saying false', check_case.name));
    end if;

    perform set_config('request.jwt.claims', json_build_object('sub', check_case.first_member, 'role', 'authenticated')::text, true);
    todo := public.set_todo_removal(finished_id, false);
    select * into stored from public.todos where id = finished_id;
    if stored.id = finished_id and stored is not distinct from todo and stored.removed_at is null
       and stored.removal_asked_by is null and stored.removal_asked_at is null then
      passed := passed + 1;
    else
      failures := array_append(failures, format('19i %s should be able to withdraw their own removal request', check_case.name));
    end if;

    prior := public.set_todo_removal(finished_id, true);
    perform set_config('request.jwt.claims', json_build_object('sub', check_case.second_member, 'role', 'authenticated')::text, true);
    todo := public.set_todo_removal(finished_id, true);
    select * into stored from public.todos where id = finished_id;
    if stored.id = finished_id and stored is not distinct from todo
       and stored.removed_at is not null and stored.removed_by = check_case.second_member
       and stored.removal_asked_by = check_case.first_member and stored.removal_asked_at = prior.removal_asked_at
       and stored.is_finished and stored.finished_at = finished_before.finished_at and stored.journal_date = finished_before.journal_date then
      passed := passed + 1;
    else
      failures := array_append(failures, format('19j Two requests, %s first, should bin the same finished journal entry', check_case.name));
    end if;

    todo := public.restore_todo(finished_id);
    select * into stored from public.todos where id = finished_id;
    if stored.id = finished_id and stored is not distinct from todo and stored.is_finished
       and stored.finished_at = finished_before.finished_at and stored.journal_date = finished_before.journal_date
       and stored.removed_at is null and stored.removed_by is null and stored.removal_asked_by is null and stored.removal_asked_at is null then
      passed := passed + 1;
    else
      failures := array_append(failures, format('19k Restoring after %s asked first should clear both requests and preserve the journal entry', check_case.name));
    end if;
  end loop;

  -- ===== Comments =====
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 20a. Ada adds a comment with only the to-do and the words. The database stamps it.
  begin
    insert into public.todo_comments (todo_id, body) values (open_id, 'Ada here')
    returning * into ada_comment;
    if ada_comment.todo_id = open_id and ada_comment.body = 'Ada here'
       and ada_comment.created_by = ada and ada_comment.couple_id = space_one
       and ada_comment.created_at is not null then
      passed := passed + 1;
    else
      failures := array_append(failures, '20a Ada adds a comment with her name, space and creation time');
    end if;
  exception when others then
    failures := array_append(failures, format('20a Ada adds a comment (%s: %s)', sqlstate, sqlerrm));
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 20b. Ben adds a comment to the same to-do, stamped with his own name.
  begin
    insert into public.todo_comments (todo_id, body) values (open_id, 'Ben here')
    returning * into ben_comment;
    if ben_comment.todo_id = open_id and ben_comment.body = 'Ben here'
       and ben_comment.created_by = ben and ben_comment.couple_id = space_one
       and ben_comment.created_at is not null then
      passed := passed + 1;
    else
      failures := array_append(failures, '20b Ben adds a comment with his name, space and creation time');
    end if;
  exception when others then
    failures := array_append(failures, format('20b Ben adds a comment (%s: %s)', sqlstate, sqlerrm));
  end;

  -- 21a. Ben cannot edit Ada's comment.
  update public.todo_comments set body = 'Changed by Ben' where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('21a Ben editing Ada''s comment should change 0 rows (got %s)', n)); end if;

  -- 21b. Ben cannot delete Ada's comment.
  delete from public.todo_comments where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('21b Ben deleting Ada''s comment should change 0 rows (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 21c. Ada can change the words in her own comment.
  update public.todo_comments set body = 'Edited by Ada' where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 1 and exists (select 1 from public.todo_comments where id = ada_comment.id and body = 'Edited by Ada') then
    passed := passed + 1;
  else
    failures := array_append(failures, '21c Ada can edit her own comment');
  end if;

  -- 21d. Ada can delete her own comment.
  delete from public.todo_comments where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('21d Ada can delete her own comment (got %s rows)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 22a. An empty comment is refused.
  raised := false;
  begin
    insert into public.todo_comments (todo_id, body) values (open_id, '');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '22a An empty comment should be refused'); end if;

  -- 22b. A 2001-character comment is refused.
  raised := false;
  begin
    insert into public.todo_comments (todo_id, body) values (open_id, repeat('x', 2001));
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '22b A 2001-character comment should be refused'); end if;

  -- 22c. A 2000-character comment fits.
  begin
    insert into public.todo_comments (todo_id, body) values (open_id, repeat('x', 2000));
    get diagnostics n = row_count;
    if n = 1 then passed := passed + 1; else failures := array_append(failures, '22c A 2000-character comment fits'); end if;
  exception when others then
    failures := array_append(failures, format('22c A 2000-character comment fits (%s: %s)', sqlstate, sqlerrm));
  end;

  -- 22d. Ben cannot name the author when adding a comment.
  raised := false;
  begin
    insert into public.todo_comments (todo_id, body, created_by) values (open_id, 'Naming the author', ben);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '22d Naming the comment author on insert should be refused'); end if;

  -- 22e. Ben cannot name the space when adding a comment.
  raised := false;
  begin
    insert into public.todo_comments (todo_id, body, couple_id) values (open_id, 'Naming the space', space_one);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '22e Naming the comment space on insert should be refused'); end if;

  -- 22f. Ben cannot change which to-do his comment belongs to.
  raised := false;
  begin
    update public.todo_comments set todo_id = finished_id where id = ben_comment.id;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '22f Updating the to-do on a comment should be refused'); end if;

  -- 22g. Even assigning his own name on his own comment is refused.
  raised := false;
  begin
    update public.todo_comments set created_by = ben where id = ben_comment.id;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '22g Updating the author on a comment should be refused'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- 23a. Cat cannot add a comment in the other space.
  raised := false;
  begin
    insert into public.todo_comments (todo_id, body) values (open_id, 'Cat here');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '23a Cat commenting in the other space should be refused'); end if;

  -- 23b. Cat sees none of the comments in the other space.
  select count(*) into n from public.todo_comments where todo_id = open_id;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('23b Cat sees 0 comments on the other space''s to-do (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);

  -- 23c. Eve, who has no space, cannot add a comment.
  raised := false;
  begin
    insert into public.todo_comments (todo_id, body) values (open_id, 'Eve here');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '23c Eve commenting without a space should be refused'); end if;

  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);

  -- 23d. A signed-out visitor cannot read to-do comments.
  raised := false;
  begin
    select count(*) into n from public.todo_comments where todo_id = open_id;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '23d A signed-out visitor reading comments should be refused'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- 24a. Ada can still comment on a finished to-do.
  begin
    insert into public.todo_comments (todo_id, body) values (finished_id, 'One last thought')
    returning * into ada_comment;
    if ada_comment.todo_id = finished_id and ada_comment.created_by = ada
       and exists (select 1 from public.todos where id = finished_id and is_finished) then
      passed := passed + 1;
    else
      failures := array_append(failures, '24a Ada can comment on a finished to-do');
    end if;
  exception when others then
    failures := array_append(failures, format('24a Ada can comment on a finished to-do (%s: %s)', sqlstate, sqlerrm));
  end;

  -- 24b-c. Only Ada can remove her unfinished to-do. Saying false leaves it alone.
  open_before := public.set_todo_done(open_id, true, utc_today);
  select array_agg(id order by id) into comment_ids from public.todo_comments where todo_id = open_id;
  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  raised := false;
  begin perform public.set_todo_removal(open_id, true);
  exception when raise_exception then raised := true;
  end;
  select * into stored from public.todos where id = open_id;
  if raised and stored.id = open_id and stored is not distinct from open_before then passed := passed + 1;
  else failures := array_append(failures, '24b Ben removing Ada''s unfinished to-do should be refused and leave it unchanged'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  todo := public.set_todo_removal(open_id, false);
  select * into stored from public.todos where id = open_id;
  if todo.id = open_id and todo is not distinct from open_before and stored is not distinct from open_before then passed := passed + 1;
  else failures := array_append(failures, '24c Ada saying false on an unfinished to-do should leave it unchanged'); end if;

  -- 24d. Moving it to the bin preserves the pending tick and the comments.
  todo := public.set_todo_removal(open_id, true);
  select * into stored from public.todos where id = open_id;
  if stored.id = open_id and stored is not distinct from todo and stored.removed_at is not null and stored.removed_by = ada
     and not stored.is_finished and stored.marked_done_by = ada and stored.marked_done_at = open_before.marked_done_at
     and ben_comment.id = any(comment_ids)
     and comment_ids = array(select id from public.todo_comments where todo_id = open_id order by id) then
    passed := passed + 1;
  else
    failures := array_append(failures, '24d Ada should bin her unfinished to-do with her tick and all comments intact');
  end if;

  -- 24e-f. A second removal preserves the original removal time. Ben cannot tick a binned to-do.
  prior := stored;
  todo := public.set_todo_removal(open_id, true);
  select * into stored from public.todos where id = open_id;
  if todo.id = open_id and todo.removed_at = prior.removed_at and todo is not distinct from prior and stored is not distinct from prior then
    passed := passed + 1;
  else
    failures := array_append(failures, '24e Repeating removal should return the original binned row');
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  raised := false;
  begin perform public.set_todo_done(open_id, true, utc_today);
  exception when raise_exception then raised := true;
  end;
  select * into stored from public.todos where id = open_id;
  if raised and stored.id = open_id and stored is not distinct from prior then passed := passed + 1;
  else failures := array_append(failures, '24f Ticking a binned to-do should be refused and leave its state unchanged'); end if;

  -- 24g-i. Use a live journal entry for removal and a binned to-do for restore.
  -- Either call would change its target if made by an authorized member.
  select * into strict finished_before from public.todos where id = finished_id;
  for check_case in select * from (values ('Cat', cat), ('Eve', eve)) as people(name, person)
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', check_case.person, 'role', 'authenticated')::text, true);
    begin
      perform public.set_todo_removal(finished_id, true);
      failures := array_append(failures, format('24g %s could request removal in Ada''s space', check_case.name));
    exception when raise_exception then passed := passed + 1;
    end;
    begin
      perform public.restore_todo(open_id);
      failures := array_append(failures, format('24h %s could restore a to-do in Ada''s space', check_case.name));
    exception when raise_exception then passed := passed + 1;
    end;

    perform set_config('role', 'none', true);
    select * into stored from public.todos where id = open_id;
    select * into todo from public.todos where id = finished_id;
    if stored.id = open_id and stored is not distinct from prior and todo.id = finished_id and todo is not distinct from finished_before then
      passed := passed + 1;
    else
      failures := array_append(failures, format('24i The owner should see both original rows after %s tried the bin functions', check_case.name));
    end if;
    perform set_config('role', 'authenticated', true);
  end loop;

  -- 24j-k. Ben can restore Ada's to-do. Restoring it a second time changes nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  todo := public.restore_todo(open_id);
  select * into stored from public.todos where id = open_id;
  if stored.id = open_id and stored is not distinct from todo and stored.removed_at is null and stored.removed_by is null
     and not stored.is_finished and stored.marked_done_by = ada and stored.marked_done_at = open_before.marked_done_at
     and comment_ids = array(select id from public.todo_comments where todo_id = open_id order by id) then
    passed := passed + 1;
  else
    failures := array_append(failures, '24j Ben restoring Ada''s to-do should preserve her tick and all its comments');
  end if;
  prior := stored;
  todo := public.restore_todo(open_id);
  select * into stored from public.todos where id = open_id;
  if todo.id = open_id and todo is not distinct from prior and stored is not distinct from prior then passed := passed + 1;
  else failures := array_append(failures, '24k Restoring an active to-do should return it unchanged'); end if;

  -- ===== Recycle bin limits and comment cleanup =====
  declare
    cat_id uuid;
    open_ids uuid[] := '{}';
    finished_ids uuid[] := '{}';
    first_comment_id uuid;
    bin_id uuid;
    expected_open uuid[];
    actual_open uuid[];
    actual_finished uuid[];
  begin
    -- Remove Cat's first so it would be the oldest entry if trimming crossed spaces.
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    insert into public.todos (title) values ('Keep in Cat''s bin') returning id into cat_id;
    perform public.set_todo_removal(cat_id, true);

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    for i in 1..5 loop
      insert into public.todos (title) values (format('Open bin item %s', i)) returning id into bin_id;
      open_ids := array_append(open_ids, bin_id);
      if i = 1 then
        -- 25a. The oldest to-do has a comment before it enters the bin.
        insert into public.todo_comments (todo_id, body) values (bin_id, 'Goes with the oldest to-do')
        returning id into first_comment_id;
        if exists (select 1 from public.todo_comments where id = first_comment_id and todo_id = bin_id) then
          passed := passed + 1;
        else
          failures := array_append(failures, '25a The oldest unfinished to-do should have a comment before removal');
        end if;
      end if;
      -- PGlite can give successive calls the same millisecond. Keep removal times distinct.
      perform pg_sleep(0.005);
      perform public.set_todo_removal(bin_id, true);
    end loop;

    -- 25b-d. Read as the owner so row-level security cannot hide a leftover row or comment.
    perform set_config('role', 'none', true);
    expected_open := open_ids[2:5];
    select array_agg(id order by removed_at, id) into actual_open from public.todos
    where couple_id = space_one and not is_finished and removed_at is not null;
    if actual_open = expected_open then passed := passed + 1;
    else failures := array_append(failures, '25b The unfinished bin should hold exactly the last four removals'); end if;

    if not exists (select 1 from public.todos where id = open_ids[1])
       and not exists (select 1 from public.todo_comments where todo_id = open_ids[1] or id = first_comment_id) then
      passed := passed + 1;
    else
      failures := array_append(failures, '25c Evicting the oldest unfinished to-do should delete it and its comment');
    end if;
    if exists (select 1 from public.todos where id = cat_id and couple_id = space_two
               and not is_finished and removed_at is not null and removed_by = cat) then
      passed := passed + 1;
    else
      failures := array_append(failures, '25d Cat''s earlier removal should survive in her own space''s bin');
    end if;

    -- 25e. Restoring one of the four leaves the other three in the bin.
    perform set_config('role', 'authenticated', true);
    perform public.restore_todo(open_ids[4]);
    perform set_config('role', 'none', true);
    expected_open := array_remove(expected_open, open_ids[4]);
    select array_agg(id order by removed_at, id) into actual_open from public.todos
    where couple_id = space_one and not is_finished and removed_at is not null;
    if actual_open = expected_open and exists (
      select 1 from public.todos where id = open_ids[4] and removed_at is null and not is_finished
    ) then passed := passed + 1;
    else failures := array_append(failures, '25e Restoring from a full bin should leave the other three entries'); end if;

    -- 25f. A new removal fills the vacant place and all three previous entries survive.
    perform set_config('role', 'authenticated', true);
    insert into public.todos (title) values ('Fill the empty place') returning id into bin_id;
    perform pg_sleep(0.005);
    perform public.set_todo_removal(bin_id, true);
    perform set_config('role', 'none', true);
    expected_open := array_append(expected_open, bin_id);
    select array_agg(id order by removed_at, id) into actual_open from public.todos
    where couple_id = space_one and not is_finished and removed_at is not null;
    if actual_open = expected_open then passed := passed + 1;
    else failures := array_append(failures, '25f Refilling the unfinished bin should keep all three earlier entries'); end if;
    perform set_config('role', 'authenticated', true);

    for i in 1..5 loop
      -- Ada ticks first, then Ben finishes and makes the first removal request.
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      insert into public.todos (title) values (format('Finished bin item %s', i)) returning id into bin_id;
      finished_ids := array_append(finished_ids, bin_id);
      perform public.set_todo_done(bin_id, true, utc_today);
      perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
      perform public.set_todo_done(bin_id, true, utc_today);
      perform public.set_todo_removal(bin_id, true);
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      perform pg_sleep(0.005);
      perform public.set_todo_removal(bin_id, true);

      if i in (1, 5) then
        perform set_config('role', 'none', true);
        select array_agg(id order by removed_at, id) filter (where not is_finished),
               array_agg(id order by removed_at, id) filter (where is_finished)
        into actual_open, actual_finished
        from public.todos where couple_id = space_one and removed_at is not null;
        if i = 1 then
          -- 25g. The first finished entry coexists with all four unfinished entries.
          if actual_finished = finished_ids and actual_open = expected_open then passed := passed + 1;
          else failures := array_append(failures, '25g A finished removal should leave four unfinished and one finished in their bins'); end if;
        else
          -- 25h. The fifth finished removal evicts just the oldest finished to-do.
          if actual_finished = finished_ids[2:5] and actual_open = expected_open
             and not exists (select 1 from public.todos where id = finished_ids[1]) then
            passed := passed + 1;
          else
            failures := array_append(failures, '25h Only the oldest finished to-do should be deleted when its bin overflows');
          end if;
        end if;
        perform set_config('role', 'authenticated', true);
      end if;
    end loop;
  end;

  -- 26a. The request table is gone. Check the catalog as the table owner.
  perform set_config('role', 'none', true);
  if to_regclass('public.requests') is null then
    passed := passed + 1;
  else
    failures := array_append(failures, '26a The request table should be gone');
  end if;

  -- 26b. The public request status function is gone.
  if to_regprocedure('public.set_request_status(uuid, text)') is null then
    passed := passed + 1;
  else
    failures := array_append(failures, '26b The request status function should be gone');
  end if;

  -- 26c. The private request addressing function is gone.
  if to_regprocedure('private.address_request()') is null then
    passed := passed + 1;
  else
    failures := array_append(failures, '26c The request addressing function should be gone');
  end if;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI TO-DOS TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI TO-DOS TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
