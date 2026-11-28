-- Test for migrations/20261127000000_foundations.sql
--
-- Safe to run against the live database. It creates three throw-away people, acts as each of
-- them in turn, and checks that the access rules hold. It ALWAYS ends by raising an error on
-- purpose: that error carries the result summary and makes the database roll back everything
-- the test did, so no test rows survive.
--
-- A passing run ends with:  BABABOI FOUNDATIONS TEST: all N checks passed.

do $test$
declare
  ada  constant uuid := '00000000-0000-4000-8000-0000000000a1';
  ben  constant uuid := '00000000-0000-4000-8000-0000000000b2';
  cat  constant uuid := '00000000-0000-4000-8000-0000000000c3';  -- the outsider

  space_id  uuid;
  joined_id uuid;
  code      text;
  space_nm  text;
  n         int;
  raised    boolean;
  passed    int := 0;
  failures  text[] := '{}';
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values
    (ada, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ada@bababoi-test.invalid', '{"display_name": "Ada"}'),
    (ben, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ben@bababoi-test.invalid', '{"display_name": "Ben"}'),
    (cat, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cat@bababoi-test.invalid', '{"display_name": "Cat"}');

  -- 1. Signing up creates a profile carrying the typed name.
  select count(*) into n from public.profiles
  where (id = ada and display_name = 'Ada') or (id = ben and display_name = 'Ben') or (id = cat and display_name = 'Cat');
  if n = 3 then passed := passed + 1; else failures := array_append(failures, format('1 sign-up creates profiles (got %s of 3)', n)); end if;

  -- ===== Act as Ada =====
  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- 2. Ada can start a space; its name is trimmed.
  space_id := public.create_couple('  Test space  ');
  select name, invite_code into space_nm, code from public.couples where id = space_id;
  if space_nm = 'Test space' then passed := passed + 1; else failures := array_append(failures, format('2 create_couple stores trimmed name (got %L)', space_nm)); end if;

  -- 3. The invite code is 8 characters from the easy-to-read alphabet.
  if code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$' then passed := passed + 1; else failures := array_append(failures, format('3 invite code format (got %L)', code)); end if;

  -- 4. Ada sees exactly her one space and herself as its only member.
  select count(*) into n from public.couples;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('4a Ada sees 1 space (got %s)', n)); end if;
  select count(*) into n from public.couple_members;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('4b Ada sees 1 member (got %s)', n)); end if;

  -- 5. Ada cannot start a second space.
  raised := false;
  begin perform public.create_couple('Second'); exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '5 second create_couple should be refused'); end if;

  -- ===== Act as Ben, before he joins =====
  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 6. Before joining, Ben sees no spaces, no members, and only his own profile.
  select count(*) into n from public.couples;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('6a outsider sees 0 spaces (got %s)', n)); end if;
  select count(*) into n from public.couple_members;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('6b outsider sees 0 members (got %s)', n)); end if;
  select count(*) into n from public.profiles;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('6c outsider sees only own profile (got %s)', n)); end if;

  -- 7. A wrong code is refused ('0' never appears in a real code).
  raised := false;
  begin perform public.join_couple('00000000'); exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '7 wrong invite code should be refused'); end if;

  -- 8. The right code works, even typed in lower case with spaces around it.
  joined_id := public.join_couple('  ' || lower(code) || ' ');
  if joined_id = space_id then passed := passed + 1; else failures := array_append(failures, '8 join_couple with the right code'); end if;

  -- 9. Now Ben sees the space, both members, and both profiles.
  select count(*) into n from public.couples;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('9a member sees 1 space (got %s)', n)); end if;
  select count(*) into n from public.couple_members;
  if n = 2 then passed := passed + 1; else failures := array_append(failures, format('9b member sees 2 members (got %s)', n)); end if;
  select count(*) into n from public.profiles;
  if n = 2 then passed := passed + 1; else failures := array_append(failures, format('9c member sees 2 profiles (got %s)', n)); end if;

  -- 10. Ben cannot add someone to the space directly.
  raised := false;
  begin insert into public.couple_members (couple_id, user_id) values (space_id, cat); exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '10 direct insert into couple_members should be refused'); end if;

  -- 11. Ben cannot edit Ada's profile, but can edit his own.
  update public.profiles set display_name = 'Hacked' where id = ada;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, '11a editing a partner''s profile should change nothing'); end if;
  update public.profiles set display_name = 'Benjamin' where id = ben;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, '11b editing your own profile should work'); end if;

  -- 12. A member can rename the space but cannot change its invite code or delete it.
  update public.couples set name = 'Renamed' where id = space_id;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, '12a member can rename the space'); end if;
  raised := false;
  begin update public.couples set invite_code = 'AAAAAAAA' where id = space_id; exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '12b changing the invite code should be refused'); end if;
  raised := false;
  begin delete from public.couples where id = space_id; exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '12c deleting the space should be refused'); end if;

  -- ===== Act as Cat, the outsider =====
  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- 13. A third person cannot join a full space, even with the right code.
  raised := false;
  begin perform public.join_couple(code); exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '13 third person joining should be refused'); end if;

  -- 14. Cat still sees nothing of the space and cannot rename it.
  select count(*) into n from public.couples;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('14a outsider sees 0 spaces (got %s)', n)); end if;
  select count(*) into n from public.profiles;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('14b outsider sees only own profile (got %s)', n)); end if;
  update public.couples set name = 'Hijacked' where id = space_id;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, '14c outsider renaming the space should change nothing'); end if;

  -- ===== Act as a visitor who is not signed in =====
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);

  -- 15. Signed-out visitors can neither read spaces nor create one.
  raised := false;
  begin select count(*) into n from public.couples; exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '15a signed-out read of couples should be refused'); end if;
  raised := false;
  begin perform public.create_couple('Anonymous'); exception when others then raised := true; end;
  if raised then passed := passed + 1; else failures := array_append(failures, '15b signed-out create_couple should be refused'); end if;

  -- Back to the role the test started as, then report. Raising rolls everything back.
  perform set_config('role', 'none', true);

  if array_length(failures, 1) is null then
    raise exception 'BABABOI FOUNDATIONS TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI FOUNDATIONS TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
