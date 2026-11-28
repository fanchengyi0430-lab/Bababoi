-- Tests for migrations/20261128020000_journal_many_entries.sql.
-- The final exception rolls back both spaces and every test row.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000004a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000004b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000004c3';
  eve constant uuid := '00000000-0000-4000-8000-0000000004e5';
  instance constant uuid := '00000000-0000-0000-0000-000000000000';
  day1 constant date := date '2030-05-06';
  space1 uuid;
  space2 uuid;
  code text;
  entry1 public.journal_entries;
  entry2 public.journal_entries;
  stored public.journal_entries;
  prior public.journal_entries;
  blank public.journal_entries;
  attempt record;
  n int;
  error_context text;
  passed int := 0;
  failures text[] := '{}';
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values
      (ada, instance, 'authenticated', 'authenticated', 'journal-entries-ada@bababoi-test.invalid', '{"display_name":"Ada"}'),
      (ben, instance, 'authenticated', 'authenticated', 'journal-entries-ben@bababoi-test.invalid', '{"display_name":"Ben"}'),
      (cat, instance, 'authenticated', 'authenticated', 'journal-entries-cat@bababoi-test.invalid', '{"display_name":"Cat"}'),
      (eve, instance, 'authenticated', 'authenticated', 'journal-entries-eve@bababoi-test.invalid', '{"display_name":"Eve"}');

    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    space1 := public.create_couple('Journal entries test: Ada and Ben');
    select invite_code into strict code from public.couples where id = space1;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    perform public.join_couple(code);
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    space2 := public.create_couple('Journal entries test: Cat');
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

    -- S1-S3. Check the old API and constraint before using the new API.
    if to_regprocedure('public.open_journal_entry(date)') is null then passed := passed + 1;
    else failures := array_append(failures, 'S1 open_journal_entry(date) still exists'); end if;
    if to_regprocedure('public.save_journal_entry(date,text,integer)') is null then passed := passed + 1;
    else failures := array_append(failures, 'S2 save_journal_entry(date,text,integer) still exists'); end if;
    if not exists (select 1 from pg_catalog.pg_constraint
                   where conrelid = 'public.journal_entries'::regclass and conname = 'one_entry_per_day') then
      passed := passed + 1;
    else failures := array_append(failures, 'S3 The one_entry_per_day constraint still exists'); end if;

    -- S4-S7. Check both roles on each exact signature.
    for attempt in select * from (values
      ('S4', 'public.create_journal_entry(date,text)'),
      ('S5', 'public.save_journal_note(uuid,text,integer)'),
      ('S6', 'public.set_journal_favourite(uuid,boolean)'),
      ('S7', 'public.set_journal_entry_removal(uuid,boolean)')
    ) as functions(label, signature)
    loop
      if has_function_privilege('authenticated', attempt.signature, 'EXECUTE')
         and not has_function_privilege('anon', attempt.signature, 'EXECUTE') then passed := passed + 1;
      else failures := array_append(failures, 'Check ' || attempt.label || ' EXECUTE grants for ' || attempt.signature); end if;
    end loop;

    -- C1-C3. Three written entries share a day in Ada and Ben's space.
    entry1 := public.create_journal_entry(day1, 'First note');
    select * into strict stored from public.journal_entries where id = entry1.id;
    if stored is not distinct from entry1 and stored.couple_id = space1 and stored.entry_date = day1
       and stored.body = 'First note' and stored.revision = 1 and stored.created_by = ada and stored.updated_by = ada
       and stored.favourite_asked_by is null and stored.favourite_asked_at is null
       and stored.favourite_agreed_by is null and stored.favourite_agreed_at is null
       and stored.removal_asked_by is null and stored.removal_asked_at is null then passed := passed + 1;
    else failures := array_append(failures, 'C1 A written entry should start with Ada as author and editor, and no hearts or removal request'); end if;

    entry2 := public.create_journal_entry(day1, 'Second note');
    select count(*) into n from public.journal_entries where couple_id = space1 and entry_date = day1;
    if entry2.id <> entry1.id and entry2.body = 'Second note' and entry2.created_by = ada and n = 2 then passed := passed + 1;
    else failures := array_append(failures, 'C2 Ada should have two distinct entries on one day'); end if;

    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    stored := public.create_journal_entry(day1, 'Third note');
    select count(*) into n from public.journal_entries where couple_id = space1 and entry_date = day1;
    if stored.id not in (entry1.id, entry2.id) and stored.created_by = ben and stored.body = 'Third note' and n = 3 then
      passed := passed + 1;
    else failures := array_append(failures, 'C3 Ben should be the author of the third entry on that day'); end if;

    -- C4-C7. All three ways of asking for an empty note reuse Ada's own blank.
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    blank := public.create_journal_entry(day1);
    select count(*) into n from public.journal_entries where couple_id = space1 and entry_date = day1;
    if blank.created_by = ada and blank.body = '' and blank.revision = 0 and n = 4 then passed := passed + 1;
    else failures := array_append(failures, 'C4 Ada should have a new blank entry at revision zero'); end if;
    for attempt in select * from (values ('C5', 'default'), ('C6', 'empty'), ('C7', 'null')) as forms(label, form)
    loop
      case attempt.form
        when 'default' then stored := public.create_journal_entry(day1);
        when 'empty' then stored := public.create_journal_entry(day1, '');
        when 'null' then stored := public.create_journal_entry(day1, null);
      end case;
      select count(*) into n from public.journal_entries where couple_id = space1 and entry_date = day1;
      if stored is not distinct from blank and n = 4 then passed := passed + 1;
      else failures := array_append(failures, 'Check ' || attempt.label || ' should reuse the blank with a ' || attempt.form || ' body'); end if;
    end loop;

    -- C8-C10. Reuse is specific to the author, day, and an empty incoming body.
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    stored := public.create_journal_entry(day1);
    if stored.id <> blank.id and stored.created_by = ben and stored.entry_date = day1
       and stored.body = '' and stored.revision = 0 then passed := passed + 1;
    else failures := array_append(failures, 'C8 Ben should get his own blank entry'); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    stored := public.create_journal_entry(day1 + 1);
    if stored.id <> blank.id and stored.entry_date = day1 + 1 then passed := passed + 1;
    else failures := array_append(failures, 'C9 A new day should have its own blank entry'); end if;
    stored := public.create_journal_entry(day1, 'x');
    select * into strict prior from public.journal_entries where id = blank.id;
    if stored.id <> blank.id and stored.body = 'x' and prior is not distinct from blank then passed := passed + 1;
    else failures := array_append(failures, 'C10 Creating with words should leave the existing blank untouched'); end if;

    -- C11-C15. Each case starts on a new day with exactly one blank entry.
    for attempt in select * from (values
      ('C11', 11, 'words'), ('C12', 12, 'photo'), ('C13', 13, 'comment'),
      ('C14', 14, 'heart'), ('C15', 15, 'removal')
    ) as cases(label, offset_days, addition)
    loop
      blank := public.create_journal_entry(day1 + attempt.offset_days);
      case attempt.addition
        when 'words' then perform public.save_journal_note(blank.id, 'Now written', 0);
        when 'photo' then
          insert into public.journal_photos (entry_id, storage_path) values (blank.id, space1 || '/journal/blank.jpg');
        when 'comment' then
          insert into public.journal_comments (entry_id, body) values (blank.id, 'A comment');
        when 'heart' then perform public.set_journal_favourite(blank.id, true);
        when 'removal' then perform public.set_journal_entry_removal(blank.id, true);
      end case;
      stored := public.create_journal_entry(day1 + attempt.offset_days);
      select count(*) into n from public.journal_entries where couple_id = space1 and entry_date = day1 + attempt.offset_days;
      if stored.id <> blank.id and stored.body = '' and stored.revision = 0 and n = 2 then passed := passed + 1;
      else failures := array_append(failures, 'Check ' || attempt.label || ' should make a fresh blank after adding ' || attempt.addition); end if;
    end loop;

    -- C16-C17. Validate the date and the database's body length limit.
    begin
      perform public.create_journal_entry(null::date);
      failures := array_append(failures, 'C16 A null day was accepted');
    exception when raise_exception then passed := passed + 1;
    end;
    begin
      perform public.create_journal_entry(day1, repeat('x', 20001));
      failures := array_append(failures, 'C17 A 20001-character body was accepted');
    exception when check_violation then passed := passed + 1;
    end;

    -- C18-C22. The same date in another space is independent. Creating requires membership.
    perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
    stored := public.create_journal_entry(day1, 'Cat writes');
    if stored.couple_id = space2 and stored.created_by = cat and stored.entry_date = day1 then passed := passed + 1;
    else failures := array_append(failures, 'C18 Cat should create an entry on the same day in her own space'); end if;
    if not exists (select 1 from public.journal_entries where couple_id = space1) then passed := passed + 1;
    else failures := array_append(failures, 'C19 Cat can see entries in Ada and Ben''s space'); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    if not exists (select 1 from public.journal_entries where couple_id = space2) then passed := passed + 1;
    else failures := array_append(failures, 'C20 Ada can see Cat''s entries'); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);
    begin
      perform public.create_journal_entry(day1);
      failures := array_append(failures, 'C21 Eve created an entry without a space');
    exception when raise_exception then passed := passed + 1;
    end;
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      perform public.create_journal_entry(day1);
      failures := array_append(failures, 'C22 A signed-out visitor could create an entry');
    exception when insufficient_privilege then passed := passed + 1;
    end;
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

    -- N1-N3. Only a change in words moves the revision and editor stamp.
    stored := public.save_journal_note(entry1.id, 'Ada edits', 1);
    select * into strict prior from public.journal_entries where id = entry1.id;
    if stored is not distinct from prior and stored.body = 'Ada edits' and stored.revision = 2
       and stored.updated_by = ada then passed := passed + 1;
    else failures := array_append(failures, 'N1 Ada should store revision two'); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    stored := public.save_journal_note(entry1.id, 'Ben edits', 2);
    select * into strict prior from public.journal_entries where id = entry1.id;
    if stored is not distinct from prior and stored.body = 'Ben edits' and stored.revision = 3
       and stored.updated_by = ben and stored.created_by = ada then passed := passed + 1;
    else failures := array_append(failures, 'N2 Ben should store revision three with Ada still the author'); end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    perform pg_sleep(0.005);  -- Even a millisecond-resolution clock can distinguish the two saves.
    stored := public.save_journal_note(entry1.id, 'Ben edits', 3);
    if stored is not distinct from prior
       and (select e from public.journal_entries e where e.id = entry1.id) is not distinct from prior then passed := passed + 1;
    else failures := array_append(failures, 'N3 An unchanged save should preserve the whole row, including Ben''s edit stamp'); end if;

    -- N4-N8. All four mismatched revision forms must raise BB409.
    for attempt in select * from (values
      ('N4', 'stale', 2), ('N5', 'omitted', 0), ('N6', 'null', null::int), ('N7', 'future', 99)
    ) as revisions(label, form, expected)
    loop
      begin
        if attempt.form = 'omitted' then
          perform public.save_journal_note(entry1.id, 'Conflicting draft');
        else
          perform public.save_journal_note(entry1.id, 'Conflicting draft', attempt.expected);
        end if;
        failures := array_append(failures, 'Check ' || attempt.label || ' accepted a ' || attempt.form || ' revision');
      exception when sqlstate 'BB409' then passed := passed + 1;
      end;
    end loop;
    select * into strict stored from public.journal_entries where id = entry1.id;
    if stored is not distinct from prior then passed := passed + 1;
    else failures := array_append(failures, 'N8 Conflicting drafts should leave Ben''s note unchanged'); end if;

    -- N9. Revision zero is valid on an unwritten note.
    blank := public.create_journal_entry(day1 + 16);
    stored := public.save_journal_note(blank.id, 'First words', 0);
    if stored.id = blank.id and stored.revision = 1 and stored.body = 'First words' and stored.updated_by = ada then passed := passed + 1;
    else failures := array_append(failures, 'N9 Saving a blank at revision zero should store revision one'); end if;

    -- N10-N11. Preserve all six populated consensus columns and the entire sibling row.
    perform public.set_journal_favourite(entry1.id, true);
    perform public.set_journal_entry_removal(entry1.id, true);
    perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
    prior := public.set_journal_favourite(entry1.id, true);
    stored := public.save_journal_note(entry1.id, 'Edited with both hearts on', prior.revision);
    if stored.body = 'Edited with both hearts on' and stored.revision = prior.revision + 1
       and prior.favourite_asked_by = ada and stored.favourite_asked_by = prior.favourite_asked_by
       and stored.favourite_asked_at = prior.favourite_asked_at
       and prior.favourite_agreed_by = ben and stored.favourite_agreed_by = prior.favourite_agreed_by
       and stored.favourite_agreed_at = prior.favourite_agreed_at
       and prior.removal_asked_by = ada and stored.removal_asked_by = prior.removal_asked_by
       and stored.removal_asked_at = prior.removal_asked_at
       and (select e from public.journal_entries e where e.id = entry1.id) is not distinct from stored then passed := passed + 1;
    else failures := array_append(failures, 'N10 Saving words should preserve both hearts and the removal request'); end if;
    select * into strict prior from public.journal_entries where id = entry2.id;
    if prior is not distinct from entry2 then passed := passed + 1;
    else failures := array_append(failures, 'N11 Saving entry one should leave entry two on the same day unchanged'); end if;

    -- N12-N13. Quote the current revision. Only the membership check can reject the save.
    for attempt in select * from (values ('N12', cat), ('N13', eve)) as people(label, person)
    loop
      select * into strict prior from public.journal_entries where id = entry1.id;
      perform set_config('request.jwt.claims', json_build_object('sub', attempt.person, 'role', 'authenticated')::text, true);
      begin
        perform public.save_journal_note(entry1.id, 'Outsider edit', prior.revision);
        failures := array_append(failures, 'Check ' || attempt.label || ' allowed an outsider to save');
      exception when raise_exception then
        perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
        select * into stored from public.journal_entries where id = entry1.id;
        if stored is not distinct from prior then passed := passed + 1;
        else failures := array_append(failures, 'Check ' || attempt.label || ' changed the row on a refused save'); end if;
      end;
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    end loop;

    -- N14-N15. Check the anonymous grant and an unknown entry ID separately.
    perform set_config('request.jwt.claims', '{}', true);
    perform set_config('role', 'anon', true);
    begin
      perform public.save_journal_note(entry1.id, 'Anonymous', prior.revision);
      failures := array_append(failures, 'N14 A signed-out save should raise 42501');
    exception when insufficient_privilege then passed := passed + 1;
    end;
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    begin
      perform public.save_journal_note(gen_random_uuid(), 'Missing', 0);
      failures := array_append(failures, 'N15 Saving an unknown entry should raise');
    exception when raise_exception then passed := passed + 1;
    end;

    -- Two hearts. Each transition checks the complete stored and returned rows, the
    -- timestamps of surviving hearts, and a sibling on the same date.
    declare
      target public.journal_entries;
      sibling public.journal_entries;
      previous public.journal_entries;
      actual public.journal_entries;
      returned public.journal_entries;
      step record;
      denied boolean;
      heart_fields text[] := array['favourite_asked_by', 'favourite_asked_at',
                                   'favourite_agreed_by', 'favourite_agreed_at'];
    begin
      target := public.create_journal_entry(day1 + 20, 'Two hearts');
      sibling := public.create_journal_entry(day1 + 20, 'Other entry');
      perform public.set_journal_entry_removal(target.id, true);
      select * into strict previous from public.journal_entries where id = target.id;

      -- H1-H16. The expected columns name the first and second heart after each call.
      for step in
        select * from (values
          ( 1, ada, true,  ada,  null::uuid, 'Ada switches on'),
          ( 2, ada, true,  ada,  null,       'Ada alone switches on again'),
          ( 3, ben, true,  ada,  ben,        'Ben adds the second heart'),
          ( 4, ben, true,  ada,  ben,        'Ben repeats his second heart'),
          ( 5, ada, true,  ada,  ben,        'Ada repeats her first heart'),
          ( 6, ben, false, ada,  null,       'Ben takes back his second heart'),
          ( 7, ben, false, ada,  null,       'Ben cannot take back Ada''s heart'),
          ( 8, ben, true,  ada,  ben,        'Ben switches on again'),
          ( 9, ada, false, ben,  null,       'Ben keeps his stamp when Ada leaves'),
          (10, ada, false, ben,  null,       'Ada cannot take back Ben''s heart'),
          (11, ben, false, null, null,       'Ben clears the last heart'),
          (12, ben, false, null, null,       'Switching off with no hearts is a no-op'),
          (13, ben, true,  ben,  null,       'Ben can be first'),
          (14, ada, true,  ben,  ada,        'Ada can be second'),
          (15, ada, null,  ben,  null,       'A null switch takes back Ada''s heart'),
          (16, ben, null,  null, null,       'A null switch takes back the last heart')
        ) as transitions(num, person, turn_on, first_by, second_by, label) order by num
      loop
        perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
        perform pg_sleep(0.005);  -- Distinguish a rewritten stamp from a preserved one on PGlite.
        returned := public.set_journal_favourite(target.id, step.turn_on);
        select * into strict actual from public.journal_entries where id = target.id;

        if actual is not distinct from returned
           and actual.favourite_asked_by is not distinct from step.first_by
           and actual.favourite_agreed_by is not distinct from step.second_by
           and (actual.favourite_asked_at is null) = (step.first_by is null)
           and (actual.favourite_agreed_at is null) = (step.second_by is null)
           and (case
             when step.first_by = previous.favourite_asked_by then actual.favourite_asked_at = previous.favourite_asked_at
             when step.first_by = previous.favourite_agreed_by then actual.favourite_asked_at = previous.favourite_agreed_at
             else true end)
           and (step.second_by is distinct from previous.favourite_agreed_by
                or actual.favourite_agreed_at is not distinct from previous.favourite_agreed_at)
           and to_jsonb(actual) - heart_fields = to_jsonb(previous) - heart_fields
           and (select e from public.journal_entries e where e.id = sibling.id) is not distinct from sibling then
          passed := passed + 1;
        else failures := array_append(failures, 'H' || step.num || ' ' || step.label); end if;
        previous := actual;
      end loop;

      -- H17-H19. Cat cannot supply either heart. Eve has no space at all.
      for step in
        select * from (values (17, cat, false, 'Cat cannot be first'),
                              (18, cat, true,  'Cat cannot be second'),
                              (19, eve, false, 'Eve cannot switch on a heart'))
          as outsiders(num, person, add_first, label) order by num
      loop
        perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
        if step.add_first then perform public.set_journal_favourite(target.id, true); end if;
        select * into strict previous from public.journal_entries where id = target.id;
        perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
        denied := false;
        begin perform public.set_journal_favourite(target.id, true);
        exception when raise_exception then denied := true; end;
        perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
        if denied and (select e from public.journal_entries e where e.id = target.id) is not distinct from previous then
          passed := passed + 1;
        else failures := array_append(failures, 'H' || step.num || ' ' || step.label); end if;
      end loop;

      -- H20-H21. An unknown ID and a signed-out caller are refused.
      begin
        perform public.set_journal_favourite(gen_random_uuid(), true);
        failures := array_append(failures, 'H20 An unknown ID should raise for a heart');
      exception when raise_exception then passed := passed + 1; end;
      perform set_config('request.jwt.claims', '{}', true);
      perform set_config('role', 'anon', true);
      begin
        perform public.set_journal_favourite(target.id, true);
        failures := array_append(failures, 'H21 A visitor should get 42501 for a heart');
      exception when insufficient_privilege then passed := passed + 1; end;
      perform set_config('role', 'authenticated', true);
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
    end;

    -- Removal by two people.
    declare
      removal_day date := day1 + 21;
      target public.journal_entries;
      previous public.journal_entries;
      actual public.journal_entries;
      sibling_a public.journal_entries;
      sibling_b public.journal_entries;
      sibling_ids uuid[];
      sibling_entries public.journal_entries[];
      sibling_photos public.journal_photos[];
      sibling_comments public.journal_comments[];
      first_path text;
      last_path text;
      waiting constant jsonb := '{"removed":false,"paths":[]}';
      response jsonb;
      step record;
      denied boolean;
      removal_fields text[] := array['removal_asked_by', 'removal_asked_at'];
      previous_indexscan text;
    begin
      target := public.create_journal_entry(removal_day, 'Remove this entry together');
      sibling_a := public.create_journal_entry(removal_day, 'Keep this entry');
      sibling_b := public.create_journal_entry(removal_day, 'Keep this one too');
      sibling_ids := array[sibling_a.id, sibling_b.id];
      first_path := space1 || '/journal/' || target.id || '/first.jpg';
      last_path := space1 || '/journal/' || target.id || '/last.jpg';
      -- Deliberately insert the last photo first, so insertion order disagrees with sort_order.
      insert into public.journal_photos (entry_id, storage_path, sort_order) values
        (target.id, last_path, 20), (target.id, first_path, 10),
        (sibling_a.id, space1 || '/journal/' || sibling_a.id || '/keep.jpg', 0),
        (sibling_b.id, space1 || '/journal/' || sibling_b.id || '/keep.jpg', 0);
      insert into public.journal_comments (entry_id, body) values
        (target.id, 'Ada was here'), (sibling_a.id, 'Keep my first comment'), (sibling_b.id, 'Keep my next comment');
      perform public.set_journal_favourite(target.id, true);
      perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
      insert into public.journal_comments (entry_id, body) values (target.id, 'Ben was here');
      previous := public.set_journal_favourite(target.id, true);
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      select array_agg(e order by e.id) into sibling_entries from public.journal_entries e where e.id = any(sibling_ids);
      select array_agg(p order by p.id) into sibling_photos from public.journal_photos p where p.entry_id = any(sibling_ids);
      select array_agg(c order by c.id) into sibling_comments from public.journal_comments c where c.entry_id = any(sibling_ids);

      -- R1. Cat cannot start removal.
      perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
      denied := false;
      begin perform public.set_journal_entry_removal(target.id, true);
      exception when raise_exception then denied := true; end;
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      if denied and (select e from public.journal_entries e where e.id = target.id) is not distinct from previous then
        passed := passed + 1;
      else failures := array_append(failures, 'R1 Cat cannot start a removal request in another space'); end if;

      -- R2-R8. A pending request has no paths. Its requester alone can withdraw it.
      for step in
        select * from (values
          (2, ada, true,  ada,        'Ada starts a request'),
          (3, ada, true,  ada,        'Ada cannot confirm her own request'),
          (4, ben, false, ada,        'Ben cannot withdraw Ada''s request'),
          (5, ada, false, null::uuid, 'Ada can withdraw her own request'),
          (6, ada, true,  ada,        'Ada can ask again after withdrawing'),
          (7, ada, null,  null,       'Null withdraws Ada''s request'),
          (8, ada, true,  ada,        'Ada asks for the entry with two photos')
        ) as requests(num, person, ask, requester, label) order by num
      loop
        perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
        perform pg_sleep(0.005);
        response := public.set_journal_entry_removal(target.id, step.ask);
        select * into actual from public.journal_entries where id = target.id;
        if response = waiting and actual.id = target.id
           and actual.removal_asked_by is not distinct from step.requester
           and (actual.removal_asked_at is null) = (step.requester is null)
           and (step.requester is distinct from previous.removal_asked_by
                or actual.removal_asked_at is not distinct from previous.removal_asked_at)
           and to_jsonb(actual) - removal_fields = to_jsonb(previous) - removal_fields then
          passed := passed + 1;
        else failures := array_append(failures, 'R' || step.num || ' ' || step.label); end if;
        previous := actual;
      end loop;

      -- R9-R10. Cat and Eve cannot confirm Ada's pending removal.
      for step in
        select * from (values (9, cat, 'Cat'), (10, eve, 'Eve')) as outsiders(num, person, label)
      loop
        perform set_config('request.jwt.claims', json_build_object('sub', step.person, 'role', 'authenticated')::text, true);
        denied := false;
        begin perform public.set_journal_entry_removal(target.id, true);
        exception when raise_exception then denied := true; end;
        perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
        if denied and (select e from public.journal_entries e where e.id = target.id) is not distinct from previous then
          passed := passed + 1;
        else failures := array_append(failures, 'R' || step.num || ' ' || step.label || ' cannot confirm Ada''s removal'); end if;
      end loop;

      -- R11-R12. A signed-out visitor and an unknown ID are refused.
      perform set_config('request.jwt.claims', '{}', true);
      perform set_config('role', 'anon', true);
      begin
        perform public.set_journal_entry_removal(target.id, true);
        failures := array_append(failures, 'R11 A visitor should get 42501 for removal');
      exception when insufficient_privilege then passed := passed + 1; end;
      perform set_config('role', 'authenticated', true);
      perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
      begin
        perform public.set_journal_entry_removal(gen_random_uuid(), true);
        failures := array_append(failures, 'R12 An unknown ID should raise for removal');
      exception when raise_exception then passed := passed + 1; end;

      -- R13. A plain index scan could mask an unordered aggregate because the photo index
      -- already starts with (entry_id, sort_order). Allow bitmap and sequential scans here.
      previous_indexscan := current_setting('enable_indexscan');
      perform set_config('enable_indexscan', 'off', true);
      response := public.set_journal_entry_removal(target.id, true);
      perform set_config('enable_indexscan', previous_indexscan, true);
      if response = jsonb_build_object('removed', true, 'paths', jsonb_build_array(first_path, last_path)) then
        passed := passed + 1;
      else failures := array_append(failures, 'R13 Confirmation must return both paths exactly once in sort order'); end if;

      -- R14-R15. Check physical deletion and both complete sibling families as the owner.
      perform set_config('role', 'none', true);
      if not exists (select from public.journal_entries where id = target.id)
         and not exists (select from public.journal_photos where entry_id = target.id)
         and not exists (select from public.journal_comments where entry_id = target.id) then passed := passed + 1;
      else failures := array_append(failures, 'R14 Confirmed removal must delete the entry, photos and comments'); end if;
      if (select array_agg(e order by e.id) from public.journal_entries e
          where e.couple_id = space1 and e.entry_date = removal_day) = sibling_entries
         and (select array_agg(p order by p.id) from public.journal_photos p where p.entry_id = any(sibling_ids)) = sibling_photos
         and (select array_agg(c order by c.id) from public.journal_comments c where c.entry_id = any(sibling_ids)) = sibling_comments then
        passed := passed + 1;
      else failures := array_append(failures, 'R15 The other entries on the date and all their children must be untouched'); end if;
      perform set_config('role', 'authenticated', true);

      -- R16-R20. Three functions take entry IDs. The creator only accepts a date;
      -- creating on the old date must leave the deleted ID absent.
      begin
        perform public.save_journal_note(target.id, 'Already gone', target.revision);
        failures := array_append(failures, 'R16 A removed ID should raise when saving its note');
      exception when raise_exception then passed := passed + 1; end;
      begin
        perform public.set_journal_favourite(target.id, true);
        failures := array_append(failures, 'R17 A removed ID should raise when setting a heart');
      exception when raise_exception then passed := passed + 1; end;
      begin
        perform public.set_journal_entry_removal(target.id, true);
        failures := array_append(failures, 'R18 A removed ID should raise when requesting removal');
      exception when raise_exception then passed := passed + 1; end;
      begin
        perform public.create_journal_entry(target.id);
        failures := array_append(failures, 'R19 The creator should have no overload taking a removed UUID');
      exception when undefined_function then passed := passed + 1; end;
      actual := public.create_journal_entry(removal_day);
      if actual.id <> target.id and actual.entry_date = removal_day
         and not exists (select from public.journal_entries where id = target.id) then passed := passed + 1;
      else failures := array_append(failures, 'R20 Starting another entry that day should not restore the removed ID'); end if;

      -- R21. Removal also works in the reverse order, without any photos to return.
      perform public.set_journal_entry_removal(actual.id, true);
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      response := public.set_journal_entry_removal(actual.id, true);
      if response = '{"removed":true,"paths":[]}'::jsonb
         and not exists (select from public.journal_entries where id = actual.id) then passed := passed + 1;
      else failures := array_append(failures, 'R21 Removing an entry without photos should return empty paths'); end if;
    end;
    -- Table permissions and the constraint on the second heart.
    declare
      protected_entry public.journal_entries;
      rejected_constraint text;
    begin
      perform set_config('role', 'authenticated', true);
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      protected_entry := public.create_journal_entry(day1 + 40, 'Table permissions');

      -- T1-T4. Test the DELETE statement and the grant separately for each person.
      for attempt in select * from (values
        (ada, 'T1 Ada', 'T2 Ada'), (ben, 'T3 Ben', 'T4 Ben')
      ) as actors(person, statement_label, grant_label)
      loop
        perform set_config('request.jwt.claims', json_build_object('sub', attempt.person, 'role', 'authenticated')::text, true);
        begin
          delete from public.journal_entries where id = protected_entry.id;
          failures := array_append(failures, 'Check ' || attempt.statement_label || ' should get 42501 on a direct DELETE');
        exception when insufficient_privilege then passed := passed + 1; end;
        if not has_table_privilege(current_user, 'public.journal_entries', 'DELETE') then passed := passed + 1;
        else failures := array_append(failures, 'Check ' || attempt.grant_label || ' should have no DELETE grant'); end if;
      end loop;

      -- T5-T10. Each of the six columns independently rejects a direct write as Ada.
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      for attempt in select * from (values
        ('T5', 'favourite_asked_by'), ('T6', 'favourite_asked_at'),
        ('T7', 'favourite_agreed_by'), ('T8', 'favourite_agreed_at'),
        ('T9', 'removal_asked_by'), ('T10', 'removal_asked_at')
      ) as columns(label, column_name)
      loop
        begin
          execute format('update public.journal_entries set %I = null where id = $1', attempt.column_name)
            using protected_entry.id;
          failures := array_append(failures, 'Check ' || attempt.label || ' Ada should get 42501 writing ' || attempt.column_name);
        exception when insufficient_privilege then passed := passed + 1; end;
      end loop;

      -- T11-T13. Check direct insertion and the grants on all columns.
      begin
        insert into public.journal_entries (entry_date, body) values (day1 + 41, 'Direct write');
        failures := array_append(failures, 'T11 Ada should get 42501 on a direct INSERT');
      exception when insufficient_privilege then passed := passed + 1; end;
      if not has_any_column_privilege(current_user, 'public.journal_entries', 'INSERT') then passed := passed + 1;
      else failures := array_append(failures, 'T12 No entry column should grant INSERT'); end if;
      if not has_any_column_privilege(current_user, 'public.journal_entries', 'UPDATE') then passed := passed + 1;
      else failures := array_append(failures, 'T13 No entry column should grant UPDATE'); end if;

      -- T14. Even the table owner cannot set the second heart on its own.
      perform set_config('role', 'none', true);
      begin
        update public.journal_entries set favourite_agreed_at = clock_timestamp() where id = protected_entry.id;
        failures := array_append(failures, 'T14 Setting a second heart without a first should violate second_heart_needs_first');
      exception when check_violation then
        get stacked diagnostics rejected_constraint = constraint_name;
        if rejected_constraint = 'second_heart_needs_first' then passed := passed + 1;
        else failures := array_append(failures, 'T14 The violation was from ' || rejected_constraint); end if;
      end;
      perform set_config('role', 'authenticated', true);
    end;

    -- Each photo belongs to its adder, even when the partner created the entry.
    declare
      photo_entry public.journal_entries;
      photo public.journal_photos;
      first_orphan uuid;
      second_orphan uuid;
    begin
      photo_entry := public.create_journal_entry(day1 + 42, 'Photo ownership');

      -- P1-P4. Each partner sees the other's photo, and only its adder can delete it.
      for attempt in select * from (values
        (ada, ben, 'ada.jpg', 'P1 Ben', 'P2 Ada'),
        (ben, ada, 'ben.jpg', 'P3 Ada', 'P4 Ben')
      ) as photos(adder, partner, file_name, partner_label, adder_label)
      loop
        perform set_config('request.jwt.claims', json_build_object('sub', attempt.adder, 'role', 'authenticated')::text, true);
        insert into public.journal_photos (entry_id, storage_path)
        values (photo_entry.id, space1 || '/journal/' || attempt.file_name) returning * into photo;

        perform set_config('request.jwt.claims', json_build_object('sub', attempt.partner, 'role', 'authenticated')::text, true);
        delete from public.journal_photos where id = photo.id;
        get diagnostics n = row_count;
        if n = 0 and exists (select 1 from public.journal_photos p
                             where p.id = photo.id and p.created_by = attempt.adder and p.entry_id = photo_entry.id) then
          passed := passed + 1;
        else failures := array_append(failures, 'Check ' || attempt.partner_label || ' should leave the other person''s photo in place'); end if;

        perform set_config('request.jwt.claims', json_build_object('sub', attempt.adder, 'role', 'authenticated')::text, true);
        delete from public.journal_photos where id = photo.id;
        get diagnostics n = row_count;
        if n = 1 and not exists (select 1 from public.journal_photos p where p.id = photo.id) then passed := passed + 1;
        else failures := array_append(failures, 'Check ' || attempt.adder_label || ' should delete their own photo'); end if;
      end loop;

      -- P5. The table owner clears the adder on two photos, as when an account is deleted.
      insert into public.journal_photos (entry_id, storage_path)
      values (photo_entry.id, space1 || '/journal/orphan-one.jpg') returning id into first_orphan;
      insert into public.journal_photos (entry_id, storage_path)
      values (photo_entry.id, space1 || '/journal/orphan-two.jpg') returning id into second_orphan;
      perform set_config('role', 'none', true);
      update public.journal_photos set created_by = null where id in (first_orphan, second_orphan);
      select count(*) into n from public.journal_photos where id in (first_orphan, second_orphan) and created_by is null;
      if n = 2 then passed := passed + 1;
      else failures := array_append(failures, 'P5 Both photos should have a null adder'); end if;

      -- P6-P8. Cat cannot remove either photo. Ben and Ada can each remove one.
      perform set_config('role', 'authenticated', true);
      perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);
      delete from public.journal_photos where id in (first_orphan, second_orphan);
      get diagnostics n = row_count;
      if n = 0 then passed := passed + 1;
      else failures := array_append(failures, 'P6 Cat should match no photos with a null adder in another space'); end if;
      perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
      delete from public.journal_photos where id = first_orphan;
      get diagnostics n = row_count;
      if n = 1 then passed := passed + 1;
      else failures := array_append(failures, 'P7 Ben should remove the first photo with a null adder'); end if;
      perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
      delete from public.journal_photos where id = second_orphan;
      get diagnostics n = row_count;
      if n = 1 then passed := passed + 1;
      else failures := array_append(failures, 'P8 Ada should remove the second photo with a null adder'); end if;
    end;
  exception when others then
    get stacked diagnostics error_context = pg_exception_context;
    failures := array_append(failures, 'Unexpected SQLSTATE ' || sqlstate || ': ' || sqlerrm || ' (' || error_context || ')');
  end;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI JOURNAL ENTRIES TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI JOURNAL ENTRIES TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
