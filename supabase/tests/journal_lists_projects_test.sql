-- Test for migrations/20261127010000_journal_lists_projects.sql
--
-- Safe to run against the live database. This test creates five throw-away people
-- and two spaces. It always ends by raising an error carrying the result, so the
-- database rolls back every test row, including the file metadata.
--
-- A passing run ends with:  BABABOI MILESTONE 1 TEST: all N checks passed.
-- On the local test database N is 102. On a real Supabase project it is 100, with 2 skipped:
-- Supabase refuses SQL deletes on its file table, so the two file-delete checks cannot run there.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000000a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000000b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000000c3';
  dan constant uuid := '00000000-0000-4000-8000-0000000000d4';
  eve constant uuid := '00000000-0000-4000-8000-0000000000e5';
  journal_day constant date := date '2026-11-27';
  space_one uuid;
  space_two uuid;
  code text;
  entry_key uuid;
  first_stamp timestamptz;
  entry public.journal_entries;
  blank public.journal_entries;
  photo_key uuid;
  photo public.journal_photos;
  ada_comment public.journal_comments;
  ben_comment public.journal_comments;
  set_key uuid;
  add_key uuid;
  down_key uuid;
  update_75 uuid;
  update_150 uuid;
  update_3 uuid;
  project public.projects;
  file_name text;
  n int;
  raised boolean;
  passed int := 0;
  failures text[] := '{}';
  -- Checks that could not run where the test is running (see the Files section).
  skipped text[] := '{}';
  skip_note text := '';
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values
    (ada, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ada@bababoi-test.invalid', '{"display_name": "Ada"}'),
    (ben, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ben@bababoi-test.invalid', '{"display_name": "Ben"}'),
    (cat, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cat@bababoi-test.invalid', '{"display_name": "Cat"}'),
    (dan, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dan@bababoi-test.invalid', '{"display_name": "Dan"}'),
    (eve, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'eve@bababoi-test.invalid', '{"display_name": "Eve"}');

  -- ===== Create both spaces =====

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  space_one := public.create_couple('Ada and Ben');
  select invite_code into strict code from public.couples where id = space_one;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  perform public.join_couple(code);

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  space_two := public.create_couple('Cat and Dan');
  select invite_code into strict code from public.couples where id = space_two;

  perform set_config('request.jwt.claims', json_build_object('sub', dan, 'role', 'authenticated')::text, true);

  perform public.join_couple(code);

  -- ===== Journal entries =====
  -- The app never writes the journal_entries table itself: it calls save_journal_entry (write
  -- the day's note) and open_journal_entry (get the day's page, blank if new). Each save says
  -- which revision of the note it was looking at; 0 means "no entry, or a blank page".

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 1. Ada creates the shared entry with her name on both stamps; a first save is revision 1.
  entry := public.save_journal_entry(journal_day, 'hello');
  entry_key := entry.id;
  first_stamp := entry.updated_at;
  if entry_key is not null and first_stamp is not null and entry.entry_date = journal_day
     and entry.body = 'hello' and entry.couple_id = space_one and entry.created_by = ada and entry.updated_by = ada
     and entry.revision = 1 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('1 Ada creates the shared entry with her name on both stamps, at revision 1 (got revision %s)', entry.revision));
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 2a. Ben reads the entry Ada saved.
  select * into entry from public.journal_entries where id = entry_key;
  if entry.body = 'hello' and entry.revision = 1 then passed := passed + 1; else failures := array_append(failures, '2a Ben reads the entry Ada saved'); end if;

  -- 2b. Ben saves against the revision he saw and becomes the last editor.
  entry := public.save_journal_entry(journal_day, 'Ben was here', 1);
  if entry.id = entry_key and entry.body = 'Ben was here' and entry.created_by = ada
     and entry.updated_by = ben and entry.revision = 2 and entry.updated_at >= first_stamp then
    passed := passed + 1;
  else
    failures := array_append(failures, format('2b Ben saves against the revision he saw and becomes the last editor (got revision %s)', entry.revision));
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 2c. Ada saving the note with its words unchanged does not make her its last editor.
  entry := public.save_journal_entry(journal_day, 'Ben was here', 2);
  if entry.revision = 2 and entry.updated_by = ben then
    passed := passed + 1;
  else
    failures := array_append(failures, format('2c Saving unchanged words keeps the revision and the last editor (got revision %s)', entry.revision));
  end if;

  -- 3a. A stale save (Ada still looking at revision 1) raises BB409.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day, 'Another draft', 1);
    failures := array_append(failures, '3a A stale save raises BB409 (save succeeded)');
  exception
    when sqlstate 'BB409' then raised := true;
    when others then
      failures := array_append(failures, format('3a A stale save raises BB409 (got %s: %s)', sqlstate, sqlerrm));
  end;
  if raised then passed := passed + 1; end if;

  -- 3b. Ada still reads Ben's words after her stale save.
  select * into entry from public.journal_entries where id = entry_key;
  if entry.body = 'Ben was here' and entry.updated_by = ben and entry.revision = 2 then
    passed := passed + 1;
  else
    failures := array_append(failures, '3b Ada still reads the words Ben saved after her stale save');
  end if;

  -- 4a. Saving a written day as if it were blank (no revision given) raises BB409.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day, 'Another draft');
    failures := array_append(failures, '4a Saving a written day with no revision raises BB409 (save succeeded)');
  exception
    when sqlstate 'BB409' then raised := true;
    when others then
      failures := array_append(failures, format('4a Saving a written day with no revision raises BB409 (got %s: %s)', sqlstate, sqlerrm));
  end;
  if raised then passed := passed + 1; end if;

  -- 4b. The same with an explicit null revision.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day, 'Another draft', null);
    failures := array_append(failures, '4b Saving a written day with a null revision raises BB409 (save succeeded)');
  exception
    when sqlstate 'BB409' then raised := true;
    when others then
      failures := array_append(failures, format('4b Saving a written day with a null revision raises BB409 (got %s: %s)', sqlstate, sqlerrm));
  end;
  if raised then passed := passed + 1; end if;

  -- 4c. A revision the note has not reached yet raises BB409 too.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day, 'Another draft', 99);
    failures := array_append(failures, '4c Saving against a revision that does not exist raises BB409 (save succeeded)');
  exception
    when sqlstate 'BB409' then raised := true;
    when others then
      failures := array_append(failures, format('4c Saving against a revision that does not exist raises BB409 (got %s: %s)', sqlstate, sqlerrm));
  end;
  if raised then passed := passed + 1; end if;

  -- 5a. Opening a day with no entry makes a blank page at revision 0, started by whoever opened it.
  blank := public.open_journal_entry(journal_day + 10);
  if blank.id is not null and blank.id <> entry_key and blank.entry_date = journal_day + 10 and blank.body = ''
     and blank.revision = 0 and blank.couple_id = space_one and blank.created_by = ada then
    passed := passed + 1;
  else
    failures := array_append(failures, format('5a Opening a new day makes a blank page at revision 0 (got revision %s)', blank.revision));
  end if;

  -- 5b. Opening a day that already has an entry returns that entry untouched.
  entry := public.open_journal_entry(journal_day);
  if entry.id = entry_key and entry.body = 'Ben was here' and entry.revision = 2 and entry.updated_by = ben then
    passed := passed + 1;
  else
    failures := array_append(failures, '5b Opening a written day returns it untouched');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 5c. Ben opening the blank page gets the same page, not a second one.
  entry := public.open_journal_entry(journal_day + 10);
  select count(*) into n from public.journal_entries where entry_date = journal_day + 10;
  if entry.id = blank.id and entry.revision = 0 and entry.created_by = ada and n = 1 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('5c Opening a blank page twice gives the same page (rows for the day: %s)', n));
  end if;

  -- 5d. Ben writes on the blank page: revision 1, and he is its last editor.
  entry := public.save_journal_entry(journal_day + 10, 'Ben wrote first', 0);
  if entry.id = blank.id and entry.body = 'Ben wrote first' and entry.revision = 1
     and entry.created_by = ada and entry.updated_by = ben then
    passed := passed + 1;
  else
    failures := array_append(failures, format('5d Writing on a blank page gives revision 1 (got revision %s)', entry.revision));
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 5e. Ada, who also saw the page blank, is refused and Ben's words stay.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day + 10, 'Ada wrote second', 0);
    failures := array_append(failures, '5e Two people writing on the same blank page: the second is refused (save succeeded)');
  exception
    when sqlstate 'BB409' then raised := true;
    when others then
      failures := array_append(failures, format('5e Two people writing on the same blank page: the second is refused (got %s: %s)', sqlstate, sqlerrm));
  end;
  select body into strict code from public.journal_entries where id = blank.id;
  if raised and code = 'Ben wrote first' then
    passed := passed + 1;
  elsif raised then
    failures := array_append(failures, format('5e The first writer keeps their words after the refused save (got %L)', code));
  end if;

  -- 5f. Either member can remove an entry.
  delete from public.journal_entries where id = blank.id;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('5f Ada removes the entry Ben wrote on (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 5g. Ben saving against the entry Ada just removed is refused, and no half-made entry is left behind.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day + 10, 'Ben again', 1);
    failures := array_append(failures, '5g Saving onto a removed entry is refused (save succeeded)');
  exception
    when sqlstate 'BB409' then raised := true;
    when others then
      failures := array_append(failures, format('5g Saving onto a removed entry is refused (got %s: %s)', sqlstate, sqlerrm));
  end;
  select count(*) into n from public.journal_entries where entry_date = journal_day + 10;
  if raised and n = 0 then
    passed := passed + 1;
  elsif raised then
    failures := array_append(failures, format('5g A refused save leaves no entry behind (got %s)', n));
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 6a. The table itself cannot be inserted into, so the functions cannot be bypassed.
  raised := false;
  begin
    insert into public.journal_entries (entry_date) values (journal_day + 1);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '6a Direct insert into journal_entries is refused'); end if;

  -- 6b. Ada cannot name the other couple's space on insert.
  raised := false;
  begin
    insert into public.journal_entries (entry_date, couple_id) values (journal_day + 1, space_two);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '6b Ada cannot name the other space on insert'); end if;

  -- 6c. Ada cannot supply the journal author on insert.
  raised := false;
  begin
    insert into public.journal_entries (entry_date, created_by) values (journal_day + 2, ben);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '6c Ada cannot supply the journal author on insert'); end if;

  -- 6d. No column of the table has an insert or update grant.
  if not has_any_column_privilege(current_user, 'public.journal_entries', 'INSERT')
     and not has_any_column_privilege(current_user, 'public.journal_entries', 'UPDATE') then
    passed := passed + 1;
  else
    failures := array_append(failures, '6d journal_entries has no insert or update grant on any column');
  end if;

  -- 7a. Ada cannot rewrite the note directly, which would skip the "changed meanwhile?" check.
  raised := false;
  begin
    update public.journal_entries set body = 'Sneaky' where id = entry_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '7a Direct update of the note is refused'); end if;

  -- 7b. Ada cannot write created_by on an existing entry.
  raised := false;
  begin
    update public.journal_entries set created_by = ben where id = entry_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '7b Ada cannot write created_by on an existing entry'); end if;

  -- 7c. Ada cannot write updated_by on an existing entry.
  raised := false;
  begin
    update public.journal_entries set updated_by = ada where id = entry_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '7c Ada cannot write updated_by on an existing entry'); end if;

  -- 7d. Ada cannot write the revision counter.
  raised := false;
  begin
    update public.journal_entries set revision = 0 where id = entry_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '7d Ada cannot write the revision counter'); end if;

  -- 7e. Ada cannot move an entry to another space or another day.
  raised := false;
  begin
    update public.journal_entries set couple_id = space_two, entry_date = journal_day + 3 where id = entry_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '7e Ada cannot move an entry to another space or day'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- 8a. Cat sees none of space one's journal entries.
  select count(*) into n from public.journal_entries where couple_id = space_one;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('8a Cat sees none of the other space''s journal entries (got %s)', n)); end if;

  -- 8b. Cat cannot delete Ada's entry.
  delete from public.journal_entries where id = entry_key;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('8b Cat cannot delete the other space''s entry (got %s)', n)); end if;

  -- 8c. Cat saving the same day, even quoting Ada's revision, cannot reach Ada's entry.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day, 'Cat overwrites', 2);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '8c Cat saving with the other space''s revision is refused'); end if;

  -- 8d. Cat saves a separate entry for the same day.
  entry := public.save_journal_entry(journal_day, 'A different journal');
  if entry.id <> entry_key and entry.couple_id = space_two and entry.entry_date = journal_day
     and entry.created_by = cat and entry.body = 'A different journal' and entry.revision = 1 then
    passed := passed + 1;
  else
    failures := array_append(failures, '8d Cat saves a separate entry for the same day');
  end if;

  -- 8e. Cat opening that day gets her own space's page.
  blank := public.open_journal_entry(journal_day);
  if blank.id = entry.id and blank.couple_id = space_two then
    passed := passed + 1;
  else
    failures := array_append(failures, '8e Cat opening the same day gets her own page');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 8f. After all of Cat's attempts, Ada's entry still holds Ben's words.
  select * into entry from public.journal_entries where id = entry_key;
  if entry.body = 'Ben was here' and entry.revision = 2 and entry.couple_id = space_one then
    passed := passed + 1;
  else
    failures := array_append(failures, '8f The first space''s entry is untouched by the other couple');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);

  -- 9a. Eve needs a space to save a journal entry.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day, 'My note');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '9a Eve needs a space to save a journal entry'); end if;

  -- 9b. Eve needs a space to open a journal page.
  raised := false;
  begin
    perform public.open_journal_entry(journal_day);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '9b Eve needs a space to open a journal page'); end if;

  -- 9c. Eve sees no journal entries at all.
  select count(*) into n from public.journal_entries;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('9c Eve sees no journal entries (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);

  -- 10a. A signed-out visitor cannot read the journal.
  raised := false;
  begin
    select count(*) into n from public.journal_entries;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '10a A signed-out visitor cannot read the journal'); end if;

  -- 10b. A signed-out visitor cannot save a journal entry.
  raised := false;
  begin
    perform public.save_journal_entry(journal_day, 'Visitor');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '10b A signed-out visitor cannot save a journal entry'); end if;

  -- 10c. A signed-out visitor cannot open a journal page.
  raised := false;
  begin
    perform public.open_journal_entry(journal_day);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '10c A signed-out visitor cannot open a journal page'); end if;

  -- ===== Photos =====

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- 11. Ben attaches a photo to Ada's entry with his own author stamp.
  insert into public.journal_photos (entry_id, storage_path)
  values (entry_key, space_one || '/journal/' || entry_key || '/a.jpg') returning * into photo;
  photo_key := photo.id;
  if photo_key is not null and photo.created_by = ben and photo.couple_id = space_one and photo.entry_id = entry_key then
    passed := passed + 1;
  else
    failures := array_append(failures, '11 Ben attaches a photo to Ada''s entry with his own author stamp');
  end if;

  -- 12a. Ben cannot use another space's folder for a photo.
  raised := false;
  begin
    insert into public.journal_photos (entry_id, storage_path)
    values (entry_key, space_two || '/journal/' || entry_key || '/b.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '12a Ben cannot use another space''s folder for a photo'); end if;

  -- 12b. A photo path needs a folder.
  raised := false;
  begin
    insert into public.journal_photos (entry_id, storage_path) values (entry_key, 'b.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '12b A photo path needs a folder'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- 13a. Cat cannot attach a photo from her folder to Ada's entry.
  raised := false;
  begin
    insert into public.journal_photos (entry_id, storage_path)
    values (entry_key, space_two || '/journal/' || entry_key || '/c.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '13a Cat cannot attach a photo from her folder to Ada''s entry'); end if;

  -- 13b. Cat sees no photos from the other space.
  select count(*) into n from public.journal_photos where couple_id = space_one;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('13b Cat sees no photos from the other space (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 14a. Ada can edit the caption, highlight and order.
  update public.journal_photos set caption = 'Ada edited', is_highlight = true, sort_order = 1
  where id = photo_key returning * into photo;
  if photo.caption = 'Ada edited' and photo.is_highlight = true and photo.sort_order = 1 then
    passed := passed + 1;
  else
    failures := array_append(failures, '14a Ada can edit the caption, highlight and order');
  end if;

  -- 14b. Ada cannot write the storage path.
  raised := false;
  begin
    update public.journal_photos set storage_path = space_one || '/new.jpg' where id = photo_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '14b Ada cannot write the storage path'); end if;

  -- 14c. Ada cannot write the photo entry ID.
  raised := false;
  begin
    update public.journal_photos set entry_id = entry_key where id = photo_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '14c Ada cannot write the photo entry ID'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 14d. Ben can edit the caption, highlight and order.
  update public.journal_photos set caption = 'Ben edited', is_highlight = false, sort_order = 2
  where id = photo_key returning * into photo;
  if photo.caption = 'Ben edited' and photo.is_highlight = false and photo.sort_order = 2 then
    passed := passed + 1;
  else
    failures := array_append(failures, '14d Ben can edit the caption, highlight and order');
  end if;

  -- 14e. Ben cannot write the storage path.
  raised := false;
  begin
    update public.journal_photos set storage_path = space_one || '/new.jpg' where id = photo_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '14e Ben cannot write the storage path'); end if;

  -- 14f. Ben cannot write the photo entry ID.
  raised := false;
  begin
    update public.journal_photos set entry_id = entry_key where id = photo_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '14f Ben cannot write the photo entry ID'); end if;

  -- ===== Comments =====

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 15a. Ada's comment records her as its author.
  insert into public.journal_comments (entry_id, body) values (entry_key, 'Ada here') returning * into ada_comment;
  if ada_comment.created_by = ada and ada_comment.couple_id = space_one then
    passed := passed + 1;
  else
    failures := array_append(failures, '15a Ada''s comment records her as its author');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 15b. Ben's comment records him as its author.
  insert into public.journal_comments (entry_id, body) values (entry_key, 'Ben here') returning * into ben_comment;
  if ben_comment.created_by = ben and ben_comment.couple_id = space_one then
    passed := passed + 1;
  else
    failures := array_append(failures, '15b Ben''s comment records him as its author');
  end if;

  -- 16a. Ben cannot edit Ada's comment.
  update public.journal_comments set body = 'Ben edited' where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('16a Ben cannot edit Ada''s comment (got %s)', n)); end if;

  -- 16b. Ben cannot delete Ada's comment.
  delete from public.journal_comments where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('16b Ben cannot delete Ada''s comment (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 16c. Ada can edit her own comment.
  update public.journal_comments set body = 'Ada edited' where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('16c Ada can edit her own comment (got %s)', n)); end if;

  -- 16d. Ada can delete her own comment.
  delete from public.journal_comments where id = ada_comment.id;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('16d Ada can delete her own comment (got %s)', n)); end if;

  -- 17a. An empty comment is refused.
  raised := false;
  begin
    insert into public.journal_comments (entry_id, body) values (entry_key, '');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '17a An empty comment is refused'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- 17b. Cat cannot comment on Ada's entry.
  raised := false;
  begin
    insert into public.journal_comments (entry_id, body) values (entry_key, 'Cat here');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '17b Cat cannot comment on Ada''s entry'); end if;

  -- 17c. Cat sees no comments from Ada's space.
  select count(*) into n from public.journal_comments where couple_id = space_one;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('17c Cat sees no comments from Ada''s space (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 18a. The entry still has a photo before deletion.
  select count(*) into n from public.journal_photos where entry_id = entry_key;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('18a The entry still has a photo before deletion (got %s)', n)); end if;

  -- 18b. Ben's comment still belongs to the entry before deletion.
  select count(*) into n from public.journal_comments where entry_id = entry_key and id = ben_comment.id;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('18b Ben''s comment still belongs to the entry before deletion (got %s)', n)); end if;

  -- 18c. Ada deletes the shared entry.
  delete from public.journal_entries where id = entry_key;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('18c Ada deletes the shared entry (got %s)', n)); end if;

  perform set_config('role', 'none', true);

  -- 18d. Deleting the entry removes its photos for the table owner.
  select count(*) into n from public.journal_photos where entry_id = entry_key;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('18d Deleting the entry removes its photos for the table owner (got %s)', n)); end if;

  -- 18e. Deleting the entry removes its comments for the table owner.
  select count(*) into n from public.journal_comments where entry_id = entry_key;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('18e Deleting the entry removes its comments for the table owner (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- ===== Projects =====

  -- 32. Ada creates a set project at zero.
  insert into public.projects (name, update_mode, start_value, target_value)
  values ('Read pages', 'set', 0, 100) returning * into project;
  set_key := project.id;
  if project.created_by = ada and project.couple_id = space_one and project.current_value = 0 and project.progress = 0 then
    passed := passed + 1;
  else
    failures := array_append(failures, '32 Ada creates a set project at zero');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 33a. Ben sets the current value to 25 and progress to one quarter.
  insert into public.project_updates (project_id, value) values (set_key, 25);
  select * into project from public.projects where id = set_key;
  if project.current_value = 25 and project.progress = 0.25 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('33a Ben sets the current value to 25 and progress to one quarter (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 33b. The next set update replaces 25 with 75.
  insert into public.project_updates (project_id, value) values (set_key, 75) returning id into update_75;
  select * into project from public.projects where id = set_key;
  if project.current_value = 75 and project.progress = 0.75 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('33b The next set update replaces 25 with 75 (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 33c. A note without a value leaves the project at 75.
  insert into public.project_updates (project_id, note) values (set_key, 'Three quarters of the way');
  select * into project from public.projects where id = set_key;
  if project.current_value = 75 and project.progress = 0.75 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('33c A note without a value leaves the project at 75 (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 33d. A set value of 150 caps progress at one.
  insert into public.project_updates (project_id, value) values (set_key, 150) returning id into update_150;
  select * into project from public.projects where id = set_key;
  if project.current_value = 150 and project.progress = 1 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('33d A set value of 150 caps progress at one (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 34a. Deleting the latest value restores the previous 75.
  delete from public.project_updates where id = update_150;
  select * into project from public.projects where id = set_key;
  if project.current_value = 75 and project.progress = 0.75 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('34a Deleting the latest value restores the previous 75 (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 34b. Editing the previous value changes the project to 80.
  update public.project_updates set value = 80 where id = update_75;
  select * into project from public.projects where id = set_key;
  if project.current_value = 80 and project.progress = 0.8 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('34b Editing the previous value changes the project to 80 (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 35a. Ada cannot edit Ben's project update.
  update public.project_updates set value = 90 where id = update_75;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('35a Ada cannot edit Ben''s project update (got %s)', n)); end if;

  -- 35b. Ada cannot delete Ben's project update.
  delete from public.project_updates where id = update_75;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('35b Ada cannot delete Ben''s project update (got %s)', n)); end if;

  insert into public.projects (name, update_mode, start_value, target_value)
  values ('Walks', 'add', 0, 10) returning id into add_key;

  -- 36a. Adding three moves the project to three.
  insert into public.project_updates (project_id, value) values (add_key, 3) returning id into update_3;
  select * into project from public.projects where id = add_key;
  if project.current_value = 3 and project.progress = 0.3 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('36a Adding three moves the project to three (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 36b. Adding four more moves the project to seven.
  insert into public.project_updates (project_id, value) values (add_key, 4);
  select * into project from public.projects where id = add_key;
  if project.current_value = 7 and project.progress = 0.7 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('36b Adding four more moves the project to seven (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 36c. Deleting the first addition leaves four.
  delete from public.project_updates where id = update_3;
  select * into project from public.projects where id = add_key;
  if project.current_value = 4 and project.progress = 0.4 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('36c Deleting the first addition leaves four (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 37a. A downward goal starts at 80 with zero progress.
  insert into public.projects (name, update_mode, start_value, target_value)
  values ('Reduce time', 'set', 80, 70) returning * into project;
  down_key := project.id;
  if project.current_value = 80 and project.progress = 0 then
    passed := passed + 1;
  else
    failures := array_append(failures, '37a A downward goal starts at 80 with zero progress');
  end if;

  -- 37b. 75 is halfway from 80 down to 70.
  insert into public.project_updates (project_id, value) values (down_key, 75);
  select * into project from public.projects where id = down_key;
  if project.current_value = 75 and project.progress = 0.5 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('37b 75 is halfway from 80 down to 70 (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 37c. 85 gives zero progress toward the downward goal.
  insert into public.project_updates (project_id, value) values (down_key, 85);
  select * into project from public.projects where id = down_key;
  if project.current_value = 85 and project.progress = 0 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('37c 85 gives zero progress toward the downward goal (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 37d. 65 reaches the cap on the downward goal.
  insert into public.project_updates (project_id, value) values (down_key, 65);
  select * into project from public.projects where id = down_key;
  if project.current_value = 65 and project.progress = 1 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('37d 65 reaches the cap on the downward goal (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 38a. A goal must differ from its start.
  raised := false;
  begin
    insert into public.projects (name, start_value, target_value) values ('Same value', 10, 10);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '38a A goal must differ from its start'); end if;

  -- 38b. A caller cannot supply current_value when creating a project.
  raised := false;
  begin
    insert into public.projects (name, current_value) values ('Read chapters', 10);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '38b A caller cannot supply current_value when creating a project'); end if;

  -- 38c. A caller cannot directly edit current_value.
  raised := false;
  begin
    update public.projects set current_value = 10 where id = add_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '38c A caller cannot directly edit current_value'); end if;

  -- 38d. A caller cannot supply progress when creating a project.
  raised := false;
  begin
    insert into public.projects (name, progress) values ('Read chapters', 0.5);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '38d A caller cannot supply progress when creating a project'); end if;

  -- 38e. A caller cannot directly edit progress.
  raised := false;
  begin
    update public.projects set progress = 0.5 where id = add_key;
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '38e A caller cannot directly edit progress'); end if;

  -- 39. Changing the start to two gives six with four in updates.
  update public.projects set start_value = 2 where id = add_key;
  select * into project from public.projects where id = add_key;
  if project.current_value = 6 and project.progress = 0.5 then
    passed := passed + 1;
  else
    failures := array_append(failures, format('39 Changing the start to two gives six with four in updates (got value %s, progress %s)', project.current_value, project.progress));
  end if;

  -- 40a. A project update needs a note, value or photo.
  raised := false;
  begin
    insert into public.project_updates (project_id) values (set_key);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '40a A project update needs a note, value or photo'); end if;

  -- 40b. A project photo must be in the project's space.
  raised := false;
  begin
    insert into public.project_updates (project_id, photo_path) values (set_key, space_two || '/projects/b.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '40b A project photo must be in the project''s space'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- 41a. Cat cannot add an update to Ada's project.
  raised := false;
  begin
    insert into public.project_updates (project_id, value) values (set_key, 30);
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '41a Cat cannot add an update to Ada''s project'); end if;

  -- 41b. Cat sees no projects from Ada's space.
  select count(*) into n from public.projects where couple_id = space_one;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('41b Cat sees no projects from Ada''s space (got %s)', n)); end if;

  -- 41c. Cat sees no updates from Ada's space.
  select count(*) into n from public.project_updates where couple_id = space_one;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('41c Cat sees no updates from Ada''s space (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 41d. The set project still has its two values and one note before deletion.
  select count(*) into n from public.project_updates where project_id = set_key;
  if n = 3 then passed := passed + 1; else failures := array_append(failures, format('41d The set project still has its two values and one note before deletion (got %s)', n)); end if;

  -- 41e. Ada deletes the set project.
  delete from public.projects where id = set_key;
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('41e Ada deletes the set project (got %s)', n)); end if;

  perform set_config('role', 'none', true);

  -- 41f. Deleting the set project removes its updates for the table owner.
  select count(*) into n from public.project_updates where project_id = set_key;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('41f Deleting the set project removes its updates for the table owner (got %s)', n)); end if;

  -- ===== Files =====

  -- 42. The couple-media bucket exists and is private.
  select count(*) into n from storage.buckets where id = 'couple-media' and public is false;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('42 The couple-media bucket exists and is private (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  file_name := space_one || '/journal/x/a.jpg';

  -- 43a. Ada creates a file in her space.
  insert into storage.objects (bucket_id, name) values ('couple-media', file_name);
  get diagnostics n = row_count;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('43a Ada creates a file in her space (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 43b. Ben sees Ada's file.
  select count(*) into n from storage.objects where bucket_id = 'couple-media' and name = file_name;
  if n = 1 then passed := passed + 1; else failures := array_append(failures, format('43b Ben sees Ada''s file (got %s)', n)); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- 43c. Cat cannot see Ada's file.
  select count(*) into n from storage.objects where bucket_id = 'couple-media' and name = file_name;
  if n = 0 then passed := passed + 1; else failures := array_append(failures, format('43c Cat cannot see Ada''s file (got %s)', n)); end if;

  -- 44a. Cat cannot upload a new file into Ada's folder.
  raised := false;
  begin
    insert into storage.objects (bucket_id, name) values ('couple-media', space_one || '/journal/x/c.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '44a Cat cannot upload a new file into Ada''s folder'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ada, 'role', 'authenticated')::text, true);

  -- 44b. A file cannot start with an invalid space ID.
  raised := false;
  begin
    insert into storage.objects (bucket_id, name) values ('couple-media', 'not-a-uuid/a.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '44b A file cannot start with an invalid space ID'); end if;

  -- 44c. A file cannot sit at the top level.
  raised := false;
  begin
    insert into storage.objects (bucket_id, name) values ('couple-media', 'a.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '44c A file cannot sit at the top level'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);

  -- 44d. Eve cannot upload a new file into Ada's folder.
  raised := false;
  begin
    insert into storage.objects (bucket_id, name) values ('couple-media', space_one || '/journal/x/e.jpg');
  exception when others then raised := true;
  end;
  if raised then passed := passed + 1; else failures := array_append(failures, '44d Eve cannot upload a new file into Ada''s folder'); end if;

  perform set_config('request.jwt.claims', json_build_object('sub', cat, 'role', 'authenticated')::text, true);

  -- Checks 45a and 45b delete a file row with SQL. A real Supabase project refuses every SQL
  -- delete on its file table (files may only be removed through its Storage API), whoever asks.
  -- There these two checks are counted as skipped; they still run on the local test database.

  -- 45a. Cat cannot delete Ada's file.
  begin
    delete from storage.objects where bucket_id = 'couple-media' and name = file_name;
    get diagnostics n = row_count;
    if n = 0 then passed := passed + 1; else failures := array_append(failures, format('45a Cat cannot delete Ada''s file (got %s)', n)); end if;
  exception when insufficient_privilege then
    if sqlerrm like 'Direct deletion from storage tables is not allowed%' then
      skipped := array_append(skipped, '45a');
    else
      failures := array_append(failures, format('45a Cat cannot delete Ada''s file (got %s: %s)', sqlstate, sqlerrm));
    end if;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', ben, 'role', 'authenticated')::text, true);

  -- 45b. Ben can delete Ada's file.
  begin
    delete from storage.objects where bucket_id = 'couple-media' and name = file_name;
    get diagnostics n = row_count;
    if n = 1 then passed := passed + 1; else failures := array_append(failures, format('45b Ben can delete Ada''s file (got %s)', n)); end if;
  exception when insufficient_privilege then
    if sqlerrm like 'Direct deletion from storage tables is not allowed%' then
      skipped := array_append(skipped, '45b');
    else
      failures := array_append(failures, format('45b Ben can delete Ada''s file (got %s: %s)', sqlstate, sqlerrm));
    end if;
  end;

  -- Back to the original role. Raising the summary rolls everything back.
  perform set_config('role', 'none', true);

  if array_length(skipped, 1) is not null then
    skip_note := format(
      ' %s skipped (%s): Supabase does not allow SQL deletes on its file table, so those run only on the local test database.',
      array_length(skipped, 1), array_to_string(skipped, ', '));
  end if;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI MILESTONE 1 TEST: all % checks passed.% (Raised on purpose so every test row is rolled back.)', passed, skip_note;
  else
    raise exception 'BABABOI MILESTONE 1 TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ') || skip_note;
  end if;
end
$test$;
