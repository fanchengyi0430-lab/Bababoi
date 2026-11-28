-- Tests for migrations/20261128040000_special_days.sql.
-- The final exception rolls back both spaces and every test row.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000006a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000006b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000006c3';
  eve constant uuid := '00000000-0000-4000-8000-0000000006e5';
  instance constant uuid := '00000000-0000-0000-0000-000000000000';
  membership constant text := 'private.is_couple_member(couple_id)';
  space1 uuid;
  space2 uuid;
  code text;
  ada_day public.special_days;
  ben_day public.special_days;
  leap_day public.special_days;
  cat_day public.special_days;
  prior public.special_days;
  stored public.special_days;
  step record;
  denied boolean;
  before_count int;
  n int;
  error_context text;
  passed int := 0;
  failures text[] := '{}';
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values
      (ada, instance, 'authenticated', 'authenticated', 'special-days-ada@bababoi-test.invalid', '{"display_name":"Ada"}'),
      (ben, instance, 'authenticated', 'authenticated', 'special-days-ben@bababoi-test.invalid', '{"display_name":"Ben"}'),
      (cat, instance, 'authenticated', 'authenticated', 'special-days-cat@bababoi-test.invalid', '{"display_name":"Cat"}'),
      (eve, instance, 'authenticated', 'authenticated', 'special-days-eve@bababoi-test.invalid', '{"display_name":"Eve"}');

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    space1 := public.create_couple('Special days test: Ada and Ben');
    select invite_code into strict code from public.couples where id = space1;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform public.join_couple(code);
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    space2 := public.create_couple('Special days test: Cat');

    -- P1-P6. Check table grants separately so each failure identifies the command.
    for step in select * from (values
      (1, 'anon', 'SELECT', false), (2, 'anon', 'INSERT', false),
      (3, 'anon', 'UPDATE', false), (4, 'anon', 'DELETE', false),
      (5, 'authenticated', 'SELECT', true), (6, 'authenticated', 'DELETE', true)
    ) as grants(num, grantee, cmd, allowed)
    loop
      if has_table_privilege(step.grantee, 'public.special_days', step.cmd) = step.allowed then passed := passed + 1;
      else failures := array_append(failures, 'P' || step.num || ' Unexpected ' || step.grantee || ' ' || step.cmd || ' grant'); end if;
    end loop;

    -- P7-P17 (INSERT) and P18-P28 (UPDATE). A table-wide grant would also show up here.
    for step in select * from (values
      (7, 'name', true), (8, 'kind', true), (9, 'month', true), (10, 'day', true),
      (11, 'since_year', true), (12, 'id', false), (13, 'couple_id', false),
      (14, 'created_by', false), (15, 'updated_by', false), (16, 'created_at', false), (17, 'updated_at', false)
    ) as columns(num, col, allowed)
    loop
      if has_column_privilege('authenticated', 'public.special_days', step.col, 'INSERT') = step.allowed then passed := passed + 1;
      else failures := array_append(failures, 'P' || step.num || ' Unexpected INSERT privilege on ' || step.col); end if;
      if has_column_privilege('authenticated', 'public.special_days', step.col, 'UPDATE') = step.allowed then passed := passed + 1;
      else failures := array_append(failures, 'P' || (step.num + 11) || ' Unexpected UPDATE privilege on ' || step.col); end if;
    end loop;

    if (select relrowsecurity from pg_catalog.pg_class where oid = 'public.special_days'::regclass) then passed := passed + 1;
    else failures := array_append(failures, 'P29 Row level security must be enabled'); end if;
    if (select array_agg(cmd order by cmd) from pg_catalog.pg_policies
        where schemaname = 'public' and tablename = 'special_days') = array['DELETE', 'INSERT', 'SELECT', 'UPDATE'] then
      passed := passed + 1;
    else failures := array_append(failures, 'P30 Expected one special_days policy per command'); end if;

    -- P31-P34. SELECT can mask a relaxed write policy, and the INSERT default supplies
    -- the caller's space. Check each policy independently. A fixed path makes pg_policies
    -- render the private helper with its schema on both PGlite and hosted Postgres.
    perform set_config('search_path', 'pg_catalog, public', true);
    for step in select * from (values
      (31, 'SELECT', membership, null::text), (32, 'INSERT', null, membership),
      (33, 'UPDATE', membership, membership), (34, 'DELETE', membership, null)
    ) as policies(num, cmd, using_expr, check_expr)
    loop
      if exists (select from pg_catalog.pg_policies p where p.schemaname = 'public' and p.tablename = 'special_days'
                 and p.cmd = step.cmd and p.roles = array['authenticated']::name[]
                 and p.qual is not distinct from step.using_expr
                 and p.with_check is not distinct from step.check_expr) then passed := passed + 1;
      else failures := array_append(failures, 'P' || step.num || ' Expected the membership policy for ' || step.cmd); end if;
    end loop;

    -- A1-A3. Save the original rows for the sharing, audit and removal checks.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    insert into public.special_days (name, month, day) values ('Our first walk', 1, 12) returning * into ada_day;
    if ada_day.couple_id = space1 and ada_day.kind = 'other' and ada_day.since_year is null
       and ada_day.created_by = ada and ada_day.updated_by = ada
       and ada_day.created_at is not null and ada_day.updated_at is not null then passed := passed + 1;
    else failures := array_append(failures, 'A1 Ada should get her space, the defaults and both audit stamps'); end if;

    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    insert into public.special_days (name, kind, month, day, since_year)
    values ('Ben was born', 'birthday', 8, 9, 1998) returning * into ben_day;
    if ben_day.couple_id = space1 and ben_day.kind = 'birthday' and ben_day.since_year = 1998
       and ben_day.created_by = ben then passed := passed + 1;
    else failures := array_append(failures, 'A2 Ben should be the creator of his 1998 birthday'); end if;

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    insert into public.special_days (name, kind, month, day)
    values ('Leap anniversary', 'anniversary', 2, 29) returning * into leap_day;
    if leap_day.couple_id = space1 and leap_day.kind = 'anniversary' and leap_day.month = 2 and leap_day.day = 29 then
      passed := passed + 1;
    else failures := array_append(failures, 'A3 A February 29 anniversary should be stored'); end if;

    -- A4-A5. Eve has no default space. An anonymous visitor has no INSERT privilege.
    perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);
    begin
      insert into public.special_days (name, month, day) values ('No space', 5, 1);
      failures := array_append(failures, 'A4 Eve should be unable to insert without a space');
    exception when insufficient_privilege or not_null_violation then passed := passed + 1; end;
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      insert into public.special_days (name, month, day) values ('Signed out', 5, 1);
      failures := array_append(failures, 'A5 A visitor should get 42501 on INSERT');
    exception when insufficient_privilege then passed := passed + 1; end;

    -- A6-A9. Naming even Ada's own space must hit the column grant, independently of RLS.
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    begin
      insert into public.special_days (name, month, day, couple_id) values ('Explicit space', 5, 1, space1);
      failures := array_append(failures, 'A6 Ada should get 42501 inserting couple_id even in her space');
    exception when insufficient_privilege then passed := passed + 1; end;
    begin
      insert into public.special_days (name, month, day, couple_id) values ('Other space', 5, 1, space2);
      failures := array_append(failures, 'A7 Ada should get 42501 inserting into Cat''s space');
    exception when insufficient_privilege then passed := passed + 1; end;
    begin
      insert into public.special_days (name, month, day, created_by) values ('Explicit creator', 5, 1, ben);
      failures := array_append(failures, 'A8 Ada should get 42501 inserting created_by');
    exception when insufficient_privilege then passed := passed + 1; end;
    begin
      insert into public.special_days (name, month, day, created_at) values ('Explicit creation time', 5, 1, now());
      failures := array_append(failures, 'A9 Ada should get 42501 inserting created_at');
    exception when insufficient_privilege then passed := passed + 1; end;

    -- R1-R4. Exactly three rows exist in space 1. Both members see each other's IDs.
    for step in select * from (values
      (1, ada, 'Ada', true), (2, ben, 'Ben', true), (3, cat, 'Cat', false), (4, eve, 'Eve', false)
    ) as readers(num, person, label, member)
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      select count(*) into n from public.special_days where couple_id = space1;
      if (step.member and n = 3 and
          (select count(*) from public.special_days where id in (ada_day.id, ben_day.id, leap_day.id)) = 3)
         or (not step.member and n = 0) then passed := passed + 1;
      else failures := array_append(failures, 'R' || step.num || ' Unexpected space 1 rows visible to ' || step.label); end if;
    end loop;
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      perform 1 from public.special_days where id = ada_day.id;
      failures := array_append(failures, 'R5 A visitor should get 42501 on SELECT');
    exception when insufficient_privilege then passed := passed + 1; end;

    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    insert into public.special_days (name, month, day) values ('Cat moved in', 7, 3) returning * into cat_day;
    if cat_day.couple_id = space2 and cat_day.created_by = cat then passed := passed + 1;
    else failures := array_append(failures, 'R6 Cat should add a day to her own space'); end if;
    for step in select * from (values (7, ada, 'Ada'), (8, ben, 'Ben')) as readers(num, person, label)
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      if not exists (select from public.special_days where id = cat_day.id) then passed := passed + 1;
      else failures := array_append(failures, 'R' || step.num || ' Cat''s day was visible to ' || step.label); end if;
    end loop;

    -- V1-V15 and V27. Vary one input at a time. Each refusal must be 23514 and leave the space's count unchanged.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    for step in select * from (values
      (1, 'empty name', '', 'other', 1, 1, null::int),
      (2, 'spaces-only name', '   ', 'other', 1, 1, null),
      (3, '61-character name', repeat('x', 61), 'other', 1, 1, null),
      (4, 'holiday kind', 'Holiday', 'holiday', 1, 1, null),
      (5, 'month 0', 'Bad month', 'other', 0, 1, null),
      (6, 'month 13', 'Bad month', 'other', 13, 1, null),
      (7, 'day 0', 'Bad day', 'other', 1, 0, null),
      (8, 'January 32', 'Bad day', 'other', 1, 32, null),
      (9, 'April 31', 'Bad day', 'other', 4, 31, null),
      (10, 'June 31', 'Bad day', 'other', 6, 31, null),
      (11, 'September 31', 'Bad day', 'other', 9, 31, null),
      (12, 'November 31', 'Bad day', 'other', 11, 31, null),
      (13, 'February 30', 'Bad day', 'other', 2, 30, null),
      (14, 'year 1899', 'Bad year', 'other', 1, 1, 1899),
      (15, 'year 2201', 'Bad year', 'other', 1, 1, 2201),
      (27, 'name of only a tab and a line break', chr(9) || chr(10), 'other', 1, 1, null)
    ) as invalid(num, label, name, kind, month, day, since_year)
    loop
      select count(*) into before_count from public.special_days where couple_id = space1;
      denied := false;
      begin
        insert into public.special_days (name, kind, month, day, since_year)
        values (step.name, step.kind, step.month, step.day, step.since_year);
      exception when check_violation then denied := true; end;
      if denied and (select count(*) from public.special_days where couple_id = space1) = before_count then passed := passed + 1;
      else failures := array_append(failures, 'V' || step.num || ' Expected 23514 and no new row for ' || step.label); end if;
    end loop;

    -- V16-V26. Check both sides of the boundaries using the values actually stored.
    for step in select * from (values
      (16, repeat('x', 60), 1, 1, null::int),
      (17, 'January 31', 1, 31, null), (18, 'March 31', 3, 31, null),
      (19, 'May 31', 5, 31, null), (20, 'July 31', 7, 31, null),
      (21, 'August 31', 8, 31, null), (22, 'October 31', 10, 31, null),
      (23, 'December 31', 12, 31, null), (24, 'April 30', 4, 30, null),
      (25, 'First allowed year', 1, 1, 1900), (26, 'Last allowed year', 1, 1, 2200)
    ) as valid(num, name, month, day, since_year)
    loop
      insert into public.special_days (name, month, day, since_year)
      values (step.name, step.month, step.day, step.since_year) returning * into stored;
      if stored.name = step.name and stored.month = step.month and stored.day = step.day
         and stored.since_year is not distinct from step.since_year then passed := passed + 1;
      else failures := array_append(failures, 'V' || step.num || ' Unexpected stored value for ' || step.name); end if;
    end loop;

    -- U1-U2. Read the stored row after each edit, including both original creation fields.
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform pg_sleep(0.005); -- Separate the two clock timestamps on PGlite.
    update public.special_days set name = 'Moving day', kind = 'anniversary', month = 3, day = 31, since_year = 2020
    where id = ada_day.id;
    get diagnostics n = row_count;
    select * into strict stored from public.special_days where id = ada_day.id;
    if n = 1 and stored.name = 'Moving day' and stored.kind = 'anniversary' and stored.month = 3
       and stored.day = 31 and stored.since_year = 2020 and stored.updated_by = ben and stored.updated_at > ada_day.updated_at
       and stored.created_by = ada and stored.created_at = ada_day.created_at and stored.couple_id = space1 then passed := passed + 1;
    else failures := array_append(failures, 'U1 Ben should edit all five fields, advance the edit stamp and preserve Ada''s creation fields and space'); end if;

    update public.special_days set since_year = null where id = ada_day.id;
    get diagnostics n = row_count;
    if n = 1 and exists (select from public.special_days where id = ada_day.id and since_year is null) then passed := passed + 1;
    else failures := array_append(failures, 'U2 Ben should be able to clear since_year'); end if;

    -- U3-U8. Self-assignment isolates the column privilege from constraints and policy checks.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    for step in select * from (values
      (3, 'couple_id'), (4, 'created_by'), (5, 'updated_by'), (6, 'created_at'), (7, 'updated_at'), (8, 'id')
    ) as protected(num, col)
    loop
      begin
        execute format('update public.special_days set %I = %I where id = $1', step.col, step.col) using ada_day.id;
        failures := array_append(failures, 'U' || step.num || ' Ada should get 42501 updating ' || step.col);
      exception when insufficient_privilege then passed := passed + 1; end;
    end loop;

    select * into strict prior from public.special_days where id = ada_day.id;
    denied := false;
    begin
      update public.special_days set month = 2 where id = ada_day.id; -- The stored day is 31.
    exception when check_violation then denied := true; end;
    if denied and (select d from public.special_days d where id = ada_day.id) is not distinct from prior then passed := passed + 1;
    else failures := array_append(failures, 'U9 February 31 should raise 23514 and preserve the entire row'); end if;

    -- U10-U11. Re-read as Ada after each attempt so a hidden edit cannot look like a refusal.
    for step in select * from (values (10, cat, 'Cat'), (11, eve, 'Eve')) as outsiders(num, person, label)
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      update public.special_days set name = 'An outsider edit' where id = ada_day.id;
      get diagnostics n = row_count;
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      if n = 0 and (select d from public.special_days d where id = ada_day.id) is not distinct from prior then passed := passed + 1;
      else failures := array_append(failures, 'U' || step.num || ' ' || step.label || ' should change zero rows and leave Ada''s day intact'); end if;
    end loop;
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      update public.special_days set name = 'A visitor edit' where id = ada_day.id;
      failures := array_append(failures, 'U12 A visitor should get 42501 on UPDATE');
    exception when insufficient_privilege then passed := passed + 1; end;
    begin
      delete from public.special_days where id = ada_day.id;
      failures := array_append(failures, 'D1 A visitor should get 42501 on DELETE');
    exception when insufficient_privilege then passed := passed + 1; end;

    perform set_config('role', 'authenticated', true);
    for step in select * from (values (2, cat, 'Cat'), (3, eve, 'Eve')) as outsiders(num, person, label)
    loop
      perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
      delete from public.special_days where id = ada_day.id;
      get diagnostics n = row_count;
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      if n = 0 and (select d from public.special_days d where id = ada_day.id) is not distinct from prior then passed := passed + 1;
      else failures := array_append(failures, 'D' || step.num || ' ' || step.label || ' should delete zero rows and leave Ada''s day intact'); end if;
    end loop;

    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    delete from public.special_days where id = ada_day.id;
    get diagnostics n = row_count;
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    if n = 1 and not exists (select from public.special_days where id = ada_day.id) then passed := passed + 1;
    else failures := array_append(failures, 'D4 Ben should remove Ada''s day and it should be gone for Ada'); end if;

    delete from public.special_days where id = ben_day.id;
    get diagnostics n = row_count;
    if n = 1 and not exists (select from public.special_days where id = ben_day.id) then passed := passed + 1;
    else failures := array_append(failures, 'D5 Ada should remove Ben''s day'); end if;

    -- Include both spaces' fixture IDs in one DELETE, then verify the survivor as Cat.
    delete from public.special_days where id in (leap_day.id, cat_day.id);
    get diagnostics n = row_count;
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    if n = 1 and (select d from public.special_days d where id = cat_day.id) is not distinct from cat_day then passed := passed + 1;
    else failures := array_append(failures, 'D6 A space 1 delete must preserve Cat''s row'); end if;

    -- D7. The owner can see a surviving child even after its space and membership disappear.
    perform set_config('role', 'none', true);
    begin
      delete from public.couples where id = space2;
      get diagnostics n = row_count;
      if n = 1 and not exists (select from public.special_days where id = cat_day.id) then passed := passed + 1;
      else failures := array_append(failures, 'D7 Deleting Cat''s space should cascade to her day'); end if;
    exception when foreign_key_violation then
      failures := array_append(failures, 'D7 Deleting Cat''s space raised ' || sqlstate || ': ' || sqlerrm);
    end;
  exception when others then
    get stacked diagnostics error_context = pg_exception_context;
    failures := array_append(failures, 'Unexpected SQLSTATE ' || sqlstate || ': ' || sqlerrm || ' (' || error_context || ')');
  end;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI SPECIAL DAYS TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI SPECIAL DAYS TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
