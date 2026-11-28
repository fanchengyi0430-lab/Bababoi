-- Tests for migrations/20261128050000_notifications.sql.
-- The final exception rolls back the test users, notifications and local HTTP recorder.

do $test$
declare
  ada constant uuid := '00000000-0000-4000-8000-0000000007a1';
  ben constant uuid := '00000000-0000-4000-8000-0000000007b2';
  cat constant uuid := '00000000-0000-4000-8000-0000000007c3';
  instance constant uuid := '00000000-0000-0000-0000-000000000000';
  ada_claims constant text := json_build_object('sub', ada, 'role', 'authenticated')::text;
  ben_claims constant text := json_build_object('sub', ben, 'role', 'authenticated')::text;
  cat_claims constant text := json_build_object('sub', cat, 'role', 'authenticated')::text;
  entry_day constant date := date '2026-11-27';
  space1 uuid;
  code text;
  original_id uuid;
  todo public.todos;
  entry_id uuid;
  project_id uuid;
  weight_id uuid;
  event_no int;
  want_title text;
  want_body text;
  want_kind text;
  want_url text;
  step record;
  passed int := 0;
  failures text[] := '{}';
  error_context text;
  use_fake boolean;
  sender_owner name;
  actor uuid;
  partner uuid;
  last_log_id bigint;
  last_request_id bigint;
  logged private.notification_log;
  log_count int;
  request_count int;
  partner_tokens text[];
  captured record;
begin
  begin
    select not exists (
      select from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'net' and p.proname = 'http_post'
    ) into use_fake;
    if use_fake then
      create schema if not exists net;
      create table net.notifications_test_requests (
        id bigint generated always as identity primary key,
        endpoint text, payload jsonb, headers jsonb
      );
      create function net.http_post(
        url text, body jsonb default '{}', params jsonb default '{}',
        headers jsonb default '{"Content-Type":"application/json"}', timeout_milliseconds int default 2000
      ) returns bigint language sql security definer set search_path = '' as $record$
        insert into net.notifications_test_requests (endpoint, payload, headers)
        values ($1, $2, $4) returning id
      $record$;

      select pg_get_userbyid(p.proowner) into strict sender_owner from pg_catalog.pg_proc p
      where p.oid = 'private.notify_partner(uuid,text,text,text,text)'::regprocedure;
      execute format('grant usage on schema net to %I', sender_owner);
      execute format('grant execute on function net.http_post(text,jsonb,jsonb,jsonb,int) to %I', sender_owner);
    end if;

    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values
      (ada, instance, 'authenticated', 'authenticated', 'notifications-ada@bababoi-test.invalid', '{"display_name":"Ada"}'),
      (ben, instance, 'authenticated', 'authenticated', 'notifications-ben@bababoi-test.invalid', '{"display_name":"Ben"}'),
      (cat, instance, 'authenticated', 'authenticated', 'notifications-cat@bababoi-test.invalid', '{"display_name":"Cat"}');

    perform set_config('request.jwt.claims', ada_claims, true);
    perform set_config('role', 'authenticated', true);
    space1 := public.create_couple('Notifications test: Ada and Ben');
    select invite_code into strict code from public.couples where id = space1;
    perform set_config('request.jwt.claims', ben_claims, true);
    perform public.join_couple(code);
    perform set_config('request.jwt.claims', cat_claims, true);
    perform public.create_couple('Notifications test: Cat');
    perform set_config('role', 'none', true);

    -- P1-P4. Check both table grants and any grants on individual columns.
    for step in select * from (values
      ('P1', 'anon',          'private.push_tokens'),
      ('P2', 'authenticated', 'private.push_tokens'),
      ('P3', 'anon',          'private.notification_log'),
      ('P4', 'authenticated', 'private.notification_log')
    ) as grants(label, grantee, relation)
    loop
      if not has_table_privilege(step.grantee, step.relation, 'SELECT, INSERT, UPDATE, DELETE')
         and not has_any_column_privilege(step.grantee, step.relation, 'SELECT, INSERT, UPDATE') then passed := passed + 1;
      else failures := array_append(failures, step.label || ' Unexpected ' || step.grantee || ' access to ' || step.relation); end if;
    end loop;
    if has_table_privilege('authenticated', 'public.notification_settings', 'SELECT')
       and not has_table_privilege('authenticated', 'public.notification_settings', 'INSERT, UPDATE, DELETE')
       and not has_any_column_privilege('authenticated', 'public.notification_settings', 'INSERT, UPDATE') then passed := passed + 1;
    else failures := array_append(failures, 'P5 Authenticated users should only be able to read settings'); end if;
    if not has_table_privilege('anon', 'public.notification_settings', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
       and not has_any_column_privilege('anon', 'public.notification_settings', 'SELECT, INSERT, UPDATE, REFERENCES') then passed := passed + 1;
    else failures := array_append(failures, 'P6 Anonymous visitors should have no settings privileges'); end if;

    if (select relrowsecurity from pg_catalog.pg_class where oid = 'public.notification_settings'::regclass) then passed := passed + 1;
    else failures := array_append(failures, 'P7 Settings must have row level security enabled'); end if;
    if (select array_agg(cmd) from pg_catalog.pg_policies
        where schemaname = 'public' and tablename = 'notification_settings') = array['SELECT'] then passed := passed + 1;
    else failures := array_append(failures, 'P8 Settings must have exactly one policy, for SELECT'); end if;

    for step in select * from (values
      ('P9',  'public.set_notification_setting(text,boolean)'),
      ('P10', 'public.register_push_token(text,text)'),
      ('P11', 'public.unregister_push_token(text)')
    ) as functions(label, signature)
    loop
      if has_function_privilege('authenticated', step.signature, 'EXECUTE')
         and not has_function_privilege('anon', step.signature, 'EXECUTE') then passed := passed + 1;
      else failures := array_append(failures, step.label || ' Unexpected EXECUTE grants for ' || step.signature); end if;
    end loop;
    if not has_function_privilege('authenticated', 'private.notify_partner(uuid,text,text,text,text)', 'EXECUTE') then passed := passed + 1;
    else failures := array_append(failures, 'P12 Authenticated users should have no EXECUTE grant on notify_partner'); end if;

    -- T1-T4. The same install can be handed on to a different signed-in person.
    perform set_config('request.jwt.claims', ben_claims, true);
    perform set_config('role', 'authenticated', true);
    perform public.register_push_token('ExponentPushToken[ben-phone-1]');
    perform set_config('role', 'none', true);
    if (select count(*) = 1 and bool_and(token = 'ExponentPushToken[ben-phone-1]' and platform = 'android')
        from private.push_tokens where user_id = ben) then passed := passed + 1;
    else failures := array_append(failures, 'T1 Ben should have one Android token'); end if;
    perform set_config('role', 'authenticated', true);
    begin
      perform public.register_push_token('bad-token');
      failures := array_append(failures, 'T2 A malformed token should raise');
    exception when raise_exception then passed := passed + 1; end;
    begin
      perform public.register_push_token('ExpoPushToken[notifications-invalid-platform]', 'desktop');
      failures := array_append(failures, 'T3 An unknown platform should raise');
    exception when raise_exception then passed := passed + 1; end;
    perform set_config('request.jwt.claims', ada_claims, true);
    perform public.register_push_token('ExponentPushToken[ben-phone-1]', 'ios');
    perform set_config('role', 'none', true);
    if (select count(*) = 1 and bool_and(user_id = ada and platform = 'ios')
        from private.push_tokens where token = 'ExponentPushToken[ben-phone-1]') then passed := passed + 1;
    else failures := array_append(failures, 'T4 The transferred token should belong to Ada alone'); end if;

    perform set_config('request.jwt.claims', ben_claims, true);
    perform set_config('role', 'authenticated', true);
    perform public.unregister_push_token('ExponentPushToken[ben-phone-1]');
    perform set_config('role', 'none', true);
    if exists (select from private.push_tokens where token = 'ExponentPushToken[ben-phone-1]' and user_id = ada) then passed := passed + 1;
    else failures := array_append(failures, 'T5 Ben should be unable to unregister Ada''s token'); end if;
    perform set_config('request.jwt.claims', ada_claims, true);
    perform set_config('role', 'authenticated', true);
    perform public.unregister_push_token('ExponentPushToken[ben-phone-1]');
    perform set_config('role', 'none', true);
    if not exists (select from private.push_tokens where user_id = ada or token = 'ExponentPushToken[ben-phone-1]') then passed := passed + 1;
    else failures := array_append(failures, 'T6 Ada should be able to unregister her own token'); end if;

    -- T7. Inserts share now() in this transaction. Give the first install an earlier
    -- last-seen time so that keeping tokens alphabetically would fail this check.
    perform set_config('request.jwt.claims', ben_claims, true);
    perform set_config('role', 'authenticated', true);
    for phone in 1..5 loop
      perform public.register_push_token(format('ExpoPushToken[notifications-ben-%s]', phone));
    end loop;
    perform set_config('role', 'none', true);
    update private.push_tokens set seen_at = now() - interval '1 day'
    where user_id = ben and token = 'ExpoPushToken[notifications-ben-1]';
    perform set_config('role', 'authenticated', true);
    perform public.register_push_token('ExpoPushToken[notifications-ben-6]');
    perform set_config('role', 'none', true);
    if (select array_agg(token order by token) from private.push_tokens where user_id = ben) =
       array(select format('ExpoPushToken[notifications-ben-%s]', n) from generate_series(2, 6) n order by n) then passed := passed + 1;
    else failures := array_append(failures, 'T7 Ben should keep the five newest installs after registering six'); end if;

    if not exists (select from public.notification_settings where user_id in (ada, ben, cat)) then passed := passed + 1;
    else failures := array_append(failures, 'S0 The first notifications should exercise users with no settings row'); end if;

    for event_no in 1..28 loop
      -- Ben receives N1 with default settings. Change his settings before N3.
      if event_no = 3 then
        -- S1-S2. Check both the returned settings and the row persisted for Ben.
        declare
          saved public.notification_settings;
        begin
          perform set_config('request.jwt.claims', ben_claims, true);
          perform set_config('role', 'authenticated', true);
          saved := public.set_notification_setting('todos', false);
          perform set_config('role', 'none', true);
          if saved.user_id = ben and not saved.todos and saved.waiting and saved.journal and saved.projects
             and saved.special_days and saved.due_dates
             and (select count(*) = 1 and bool_and(s is not distinct from saved)
                  from public.notification_settings s where s.user_id in (ada, ben, cat)) then passed := passed + 1;
          else failures := array_append(failures, 'S1 Only todos should be off in Ben''s new settings row'); end if;
          perform set_config('role', 'authenticated', true);
          saved := public.set_notification_setting('due_dates', false);
          perform set_config('role', 'none', true);
          if saved.user_id = ben and not saved.todos and not saved.due_dates and saved.waiting and saved.journal
             and saved.projects and saved.special_days
             and (select count(*) = 1 and bool_and(s is not distinct from saved)
                  from public.notification_settings s where s.user_id in (ada, ben, cat)) then passed := passed + 1;
          else failures := array_append(failures, 'S2 A second setting should update the same row and preserve the first'); end if;
          perform set_config('role', 'authenticated', true);
        end;
        begin
          perform public.set_notification_setting('unknown', true);
          failures := array_append(failures, 'S3 An unknown setting should raise');
        exception when raise_exception then passed := passed + 1; end;
        begin
          perform public.set_notification_setting('todos', null);
          failures := array_append(failures, 'S4 A null switch value should raise');
        exception when raise_exception then passed := passed + 1; end;
        perform set_config('request.jwt.claims', '{}', true);
        begin
          perform public.set_notification_setting('todos', false);
          failures := array_append(failures, 'S5 A caller without a signed-in person should be refused');
        exception when raise_exception then passed := passed + 1; end;
        perform set_config('request.jwt.claims', ada_claims, true);
        perform public.set_notification_setting('waiting', true);
        if (select array_agg(user_id) from public.notification_settings) = array[ada] then passed := passed + 1;
        else failures := array_append(failures, 'S6 Ada should see only her own settings row'); end if;
        perform set_config('role', 'none', true);
      end if;
      exit when event_no = 28 and not use_fake;
      actor := case
        when event_no in (2, 5, 8, 12, 14, 15, 18, 19, 21, 22, 24) then ben
        when event_no = 26 then null
        when event_no = 27 then cat
        else ada end;
      partner := case actor when ada then ben when ben then ada end;
      want_kind := null;  -- A silent change must add no log or request.
      want_title := null;
      want_body := null;
      want_url := null;
      select coalesce(max(id), 0) into last_log_id from private.notification_log
      where recipient in (ada, ben, cat);
      select array(select token from private.push_tokens where user_id = partner order by token)
        into partner_tokens;
      if use_fake then
        select coalesce(max(id), 0) into last_request_id from net.notifications_test_requests;
      end if;

      if event_no = 26 then
        -- Both members are eligible for to-do notifications for the isolation checks.
        perform set_config('request.jwt.claims', ben_claims, true);
        perform set_config('role', 'authenticated', true);
        perform public.set_notification_setting('todos', true);
        perform set_config('role', 'none', true);
      end if;
      if event_no = 28 then
        -- A sequence increment survives the sender's exception and proves the insert
        -- actually reached the failing HTTP function.
        create sequence net.notifications_test_failure_calls;
        create or replace function net.http_post(
          url text, body jsonb default '{}', params jsonb default '{}',
          headers jsonb default '{"Content-Type":"application/json"}', timeout_milliseconds int default 2000
        ) returns bigint language plpgsql security definer set search_path = '' as $fail$
        begin
          perform nextval('net.notifications_test_failure_calls');
          raise exception 'Simulated HTTP sender failure';
        end;
        $fail$;
      end if;
      perform set_config('request.jwt.claims', case actor when ada then ada_claims when ben then ben_claims
                                                        when cat then cat_claims else '{}' end, true);
      if actor is not null then
        perform set_config('role', 'authenticated', true);
      end if;
      case event_no
        when 1 then
          insert into public.todos (title) values ('Pack lunch') returning id into original_id;
          want_kind := 'todos';
          want_title := 'Ada added a to-do';
          want_body := 'Pack lunch';
          want_url := '/lists';
        when 2 then
          insert into public.todos (title) values ('Bring a blanket');
          want_kind := 'todos';
          want_title := 'Ben added a to-do';
          want_body := 'Bring a blanket';
          want_url := '/lists';
        when 3 then  -- Ben muted new to-dos.
          insert into public.todos (title) values ('Buy apples') returning * into todo;
        when 4 then
          perform public.set_todo_done(todo.id, true);
          want_kind := 'waiting';
          want_title := 'Ada ticked a to-do';
          want_body := '“Buy apples” is waiting for your tick.';
          want_url := '/';
        when 5 then
          todo := public.set_todo_done(todo.id, true);
          want_kind := 'todos';
          want_title := 'Finished together';
          want_body := '“Buy apples” is done. It is in the journal now.';
          want_url := '/day/' || todo.journal_date;
        when 6 then
          perform public.set_todo_done(original_id, true);
          want_kind := 'waiting';
          want_title := 'Ada ticked a to-do';
          want_body := '“Pack lunch” is waiting for your tick.';
          want_url := '/';
        when 7 then  -- Ada withdraws her first tick on the other to-do.
          perform public.set_todo_done(original_id, false);
        when 8 then
          insert into public.todo_comments (todo_id, body) values (todo.id, 'The orchard was open');
          want_kind := 'todos';
          want_title := 'Ben on “Buy apples”';
          want_body := 'The orchard was open';
          want_url := '/day/' || todo.journal_date;
        when 9 then
          perform public.set_todo_removal(todo.id, true);
          want_kind := 'waiting';
          want_title := 'Ada asked to remove a finished to-do';
          want_body := '“Buy apples” is taken out of the journal only if you agree.';
          want_url := '/day/' || todo.journal_date;
        when 10 then
          entry_id := (public.create_journal_entry(entry_day, 'First line' || E'\n' || 'second line')).id;
          want_kind := 'journal';
          want_title := 'Ada added to the journal';
          want_body := 'Nov 27: First line';
          want_url := '/day/2026-11-27';
        when 11 then
          perform public.create_journal_entry(entry_day + 1, '');
          want_kind := 'journal';
          want_title := 'Ada added to the journal';
          want_body := 'A new entry for Nov 28.';
          want_url := '/day/2026-11-28';
        when 12 then
          insert into public.journal_comments (entry_id, body) values (entry_id, 'My favourite part of the day');
          want_kind := 'journal';
          want_title := 'Ben commented on Nov 27';
          want_body := 'My favourite part of the day';
          want_url := '/day/2026-11-27';
        when 13 then
          perform public.set_journal_favourite(entry_id, true);
          want_kind := 'waiting';
          want_title := 'Ada hearted an entry';
          want_body := 'Nov 27: add your heart to make it a favourite.';
          want_url := '/day/2026-11-27';
        when 14 then
          perform public.set_journal_favourite(entry_id, true);
          want_kind := 'journal';
          want_title := 'A new favourite';
          want_body := 'Ben hearted the entry from Nov 27 too.';
          want_url := '/day/2026-11-27';
        when 15 then
          perform public.set_journal_favourite(entry_id, false);
        when 16 then
          perform public.set_journal_entry_removal(entry_id, true);
          want_kind := 'waiting';
          want_title := 'Ada asked to remove an entry';
          want_body := 'The one from Nov 27. It is removed only if you agree.';
          want_url := '/day/2026-11-27';

        when 17 then
          insert into public.projects (name, metric_name, unit, start_value, target_value, update_mode)
          values ('Strength training', 'Workouts', 'sessions', 0, 40, 'add') returning id into project_id;
          want_kind := 'projects';
          want_title := 'Ada started a project';
          want_body := 'Strength training';
          want_url := '/project/' || project_id;
        when 18 then
          insert into public.project_updates (project_id, value, note) values (project_id, 3, 'Leg day');
          want_kind := 'projects';
          want_title := 'Ben updated “Strength training”';
          want_body := '+3 sessions · Leg day';
          want_url := '/project/' || project_id;
        when 19 then
          insert into public.project_updates (project_id, value) values (project_id, -1.5);
          want_kind := 'projects';
          want_title := 'Ben updated “Strength training”';
          want_body := '−1.5 sessions';
          want_url := '/project/' || project_id;
        when 20 then
          insert into public.projects (name, metric_name, unit, start_value, target_value, update_mode)
          values ('Bench press', 'Weight', 'kg', 50, 80, 'set') returning id into weight_id;
          want_kind := 'projects';
          want_title := 'Ada started a project';
          want_body := 'Bench press';
          want_url := '/project/' || weight_id;
        when 21 then
          insert into public.project_updates (project_id, value) values (weight_id, 75);
          want_kind := 'projects';
          want_title := 'Ben updated “Bench press”';
          want_body := 'Now 75 kg';
          want_url := '/project/' || weight_id;
        when 22 then
          insert into public.project_updates (project_id, note) values (project_id, 'Rest day');
          want_kind := 'projects';
          want_title := 'Ben updated “Strength training”';
          want_body := 'Rest day';
          want_url := '/project/' || project_id;
        when 23 then
          perform public.set_project_finished(project_id, true);
          want_kind := 'waiting';
          want_title := 'Ada ticked a project as finished';
          want_body := '“Strength training” is waiting for your tick.';
          want_url := '/project/' || project_id;
        when 24 then
          perform public.set_project_finished(project_id, true);
          want_kind := 'projects';
          want_title := 'Finished together';
          want_body := '“Strength training” is finished. Well done, you two.';
          want_url := '/project/' || project_id;
        when 25 then
          perform public.set_project_removal(project_id, true);
          want_kind := 'waiting';
          want_title := 'Ada asked to remove a project';
          want_body := '“Strength training” is removed only if you agree.';
          want_url := '/project/' || project_id;
        when 26 then  -- Privileged change in the shared space with no signed-in person.
          insert into public.todos (couple_id, created_by, title) values (space1, ada, 'Added from the dashboard');
        when 27 then  -- Cat has no partner in her space.
          insert into public.todos (title) values ('Cat’s own list');
        when 28 then
          insert into public.todos (title) values ('Save even when delivery fails') returning * into todo;
      end case;
      perform set_config('role', 'none', true);
      select count(*) into log_count from private.notification_log
      where recipient in (ada, ben, cat) and id > last_log_id;
      select * into logged from private.notification_log
      where recipient in (ada, ben, cat) and id > last_log_id order by id limit 1;
      if want_kind is null then
        if log_count = 0 then passed := passed + 1;
        else failures := array_append(failures, 'N' || event_no || ' Expected silence, got ' || log_count || ' log rows'); end if;
      elsif log_count = 1 and logged.recipient = partner and logged.kind = want_kind
         and logged.title = want_title and logged.body = want_body and logged.url = want_url
         and logged.phones = cardinality(partner_tokens)
         and (logged.request_id is not null) = (logged.phones > 0) then
        passed := passed + 1;
      else failures := array_append(failures, 'N' || event_no || ' Expected one matching log row for "' || want_title || '"'); end if;

      if use_fake then
        select count(*) into request_count from net.notifications_test_requests where id > last_request_id;
        if want_kind is null or cardinality(partner_tokens) = 0 then
          if request_count = 0 then passed := passed + 1;
          else failures := array_append(failures, 'N' || event_no || ' Unexpected HTTP request'); end if;
        else
          select * into captured from net.notifications_test_requests where id = logged.request_id and id > last_request_id;
          if request_count = 1 and captured.endpoint = 'https://exp.host/--/api/v2/push/send'
             and captured.headers @> '{"Content-Type":"application/json","Accept":"application/json"}'
             and jsonb_typeof(captured.payload) = 'array' then
            -- Compare sorted addresses to catch repeats, missing phones and other people's phones.
            if (select array_agg(msg->>'to' order by msg->>'to') = partner_tokens
                       and bool_and(msg @> jsonb_build_object(
                         'title', want_title, 'body', want_body, 'data', jsonb_build_object('url', want_url, 'kind', want_kind),
                         'channelId', 'partner', 'sound', 'default', 'priority', 'high'))
                from jsonb_array_elements(captured.payload) as messages(msg)) then passed := passed + 1;
            else failures := array_append(failures, 'N' || event_no || ' Wrong push addresses or payload'); end if;
          else failures := array_append(failures, 'N' || event_no || ' Expected one matching Expo request'); end if;
        end if;
        if event_no = 28 then
          if (select is_called from net.notifications_test_failure_calls)
             and exists (select from public.todos t where t.id = todo.id and t.couple_id = space1
                         and t.created_by = ada and t.title = 'Save even when delivery fails') then passed := passed + 1;
          else failures := array_append(failures, 'N28 Sender must raise and the to-do must still be saved'); end if;
        end if;
      end if;
    end loop;

    -- G. Nudges: one person points the other at something, by hand. Ben has five phones here
    -- and Ada none; Ben's nudges are on (he never touched that switch).
    declare
      got text;
      seen private.notification_log;
      before_id bigint;
      before_request bigint;
      bens_phones text[];
      picnic uuid;
      cats_todo uuid;
      binned uuid;
    begin
      if use_fake then
        -- N28 left a sender that always fails. Put the recording one back.
        create or replace function net.http_post(
          url text, body jsonb default '{}', params jsonb default '{}',
          headers jsonb default '{"Content-Type":"application/json"}', timeout_milliseconds int default 2000
        ) returns bigint language sql security definer set search_path = '' as $again$
          insert into net.notifications_test_requests (endpoint, payload, headers)
          values ($1, $2, $4) returning id
        $again$;
        select coalesce(max(id), 0) into before_request from net.notifications_test_requests;
      end if;

      if has_function_privilege('authenticated', 'public.nudge_partner(text,uuid)', 'EXECUTE')
         and not has_function_privilege('anon', 'public.nudge_partner(text,uuid)', 'EXECUTE') then passed := passed + 1;
      else failures := array_append(failures, 'G1 Unexpected EXECUTE grants for nudge_partner'); end if;
      if not has_table_privilege('anon', 'private.nudges', 'SELECT, INSERT, UPDATE, DELETE')
         and not has_table_privilege('authenticated', 'private.nudges', 'SELECT, INSERT, UPDATE, DELETE') then passed := passed + 1;
      else failures := array_append(failures, 'G2 Nobody should reach the nudges table through the API'); end if;

      -- G3-G4. A plain nudge about a to-do goes to every one of the partner's phones.
      select array(select token from private.push_tokens where user_id = ben order by token) into bens_phones;
      select coalesce(max(id), 0) into before_id from private.notification_log;
      perform set_config('request.jwt.claims', ada_claims, true);
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('todo', original_id);
      perform set_config('role', 'none', true);
      select * into seen from private.notification_log where id > before_id order by id desc limit 1;
      if got = 'sent' and (select count(*) from private.notification_log where id > before_id) = 1
         and seen.recipient = ben and seen.kind = 'nudges' and seen.title = 'Ada nudged you'
         and seen.body = 'To-do: Pack lunch' and seen.url = '/lists' and seen.phones = 5 then passed := passed + 1;
      else failures := array_append(failures, format('G3 A nudge about a to-do: got %L, logged %L / %L / %L', got, seen.title, seen.body, seen.url)); end if;
      if use_fake then
        if (select count(*) = 1 from net.notifications_test_requests where id > before_request)
           and (select array_agg(msg->>'to' order by msg->>'to') = bens_phones
                       and bool_and(msg @> jsonb_build_object(
                         'title', 'Ada nudged you', 'body', 'To-do: Pack lunch',
                         'data', jsonb_build_object('url', '/lists', 'kind', 'nudges'), 'channelId', 'partner'))
                from net.notifications_test_requests r, jsonb_array_elements(r.payload) as messages(msg)
                where r.id > before_request) then passed := passed + 1;
        else failures := array_append(failures, 'G4 The nudge should go to each of Ben''s phones, and only those'); end if;
      end if;

      -- G5. The same nudge again straight away is not sent.
      select coalesce(max(id), 0) into before_id from private.notification_log;
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('todo', original_id);
      perform set_config('role', 'none', true);
      if got = 'too_soon' and not exists (select from private.notification_log where id > before_id) then passed := passed + 1;
      else failures := array_append(failures, format('G5 The same nudge again at once should be too soon, got %L', got)); end if;

      -- G6. A nudge about something else is not held back by the first.
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('project', weight_id);
      perform set_config('role', 'none', true);
      select * into seen from private.notification_log where id > before_id order by id desc limit 1;
      if got = 'sent' and seen.recipient = ben and seen.kind = 'nudges' and seen.title = 'Ada nudged you'
         and seen.body = 'Project: Bench press' and seen.url = '/project/' || weight_id then passed := passed + 1;
      else failures := array_append(failures, format('G6 A nudge about a project: got %L, logged %L / %L', got, seen.body, seen.url)); end if;

      -- G7. Ada asked to remove this project (N25) and Ben has not answered: the nudge says so.
      select coalesce(max(id), 0) into before_id from private.notification_log;
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('project', project_id);
      perform set_config('role', 'none', true);
      select * into seen from private.notification_log where id > before_id order by id desc limit 1;
      if got = 'sent' and seen.body = 'Project: Strength training · waiting for your answer'
         and seen.url = '/project/' || project_id then passed := passed + 1;
      else failures := array_append(failures, format('G7 A nudge about something waiting: got %L, logged %L', got, seen.body)); end if;

      -- G8. Ada has no phone signed up, so Ben's nudge has nowhere to go, and is not counted.
      select coalesce(max(id), 0) into before_id from private.notification_log;
      perform set_config('request.jwt.claims', ben_claims, true);
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('entry', entry_id);
      perform set_config('role', 'none', true);
      if got = 'unreachable' and not exists (select from private.notification_log where id > before_id)
         and not exists (select from private.nudges where sender = ben) then passed := passed + 1;
      else failures := array_append(failures, format('G8 A partner with no phone should be unreachable, got %L', got)); end if;

      -- G9. Once Ada has a phone, a nudge about a journal entry reaches it, with the entry's first line.
      perform set_config('request.jwt.claims', ada_claims, true);
      perform set_config('role', 'authenticated', true);
      perform public.register_push_token('ExpoPushToken[notifications-ada-1]');
      perform set_config('request.jwt.claims', ben_claims, true);
      picnic := (public.create_journal_entry(entry_day - 1, 'Picnic by the lake' || E'\n' || 'and a nap')).id;
      perform set_config('role', 'none', true);
      select coalesce(max(id), 0) into before_id from private.notification_log;
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('entry', picnic);
      perform set_config('role', 'none', true);
      select * into seen from private.notification_log where id > before_id order by id desc limit 1;
      if got = 'sent' and seen.recipient = ada and seen.kind = 'nudges' and seen.title = 'Ben nudged you'
         and seen.body = 'Journal, Nov 26: Picnic by the lake' and seen.url = '/day/2026-11-26' and seen.phones = 1 then passed := passed + 1;
      else failures := array_append(failures, format('G9 A nudge about an entry: got %L, logged %L / %L / %L', got, seen.title, seen.body, seen.url)); end if;

      -- G10. Ben hearts it; two minutes later the same nudge goes again, and now says it is waiting.
      perform set_config('role', 'authenticated', true);
      perform public.set_journal_favourite(picnic, true);
      perform set_config('role', 'none', true);
      update private.nudges set created_at = created_at - interval '2 minutes';
      select coalesce(max(id), 0) into before_id from private.notification_log;
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('entry', picnic);
      perform set_config('role', 'none', true);
      select * into seen from private.notification_log where id > before_id order by id desc limit 1;
      if got = 'sent' and seen.kind = 'nudges'
         and seen.body = 'Journal, Nov 26: Picnic by the lake · waiting for your answer' then passed := passed + 1;
      else failures := array_append(failures, format('G10 A later nudge about a hearted entry: got %L, logged %L', got, seen.body)); end if;

      -- G11-G12. Ada switches nudges off: Ben is told so, and nothing is sent.
      perform set_config('request.jwt.claims', ada_claims, true);
      perform set_config('role', 'authenticated', true);
      if not (public.set_notification_setting('nudges', false)).nudges then passed := passed + 1;
      else failures := array_append(failures, 'G11 The nudges switch should save as off'); end if;
      perform set_config('role', 'none', true);
      update private.nudges set created_at = created_at - interval '2 minutes';
      select coalesce(max(id), 0) into before_id from private.notification_log;
      perform set_config('request.jwt.claims', ben_claims, true);
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('entry', picnic);
      perform set_config('role', 'none', true);
      if got = 'muted' and not exists (select from private.notification_log where id > before_id) then passed := passed + 1;
      else failures := array_append(failures, format('G12 A partner with nudges off should be muted, got %L', got)); end if;

      -- G13. Thirty nudges in an hour is the most one person can send.
      delete from private.nudges where sender = ada;
      insert into private.nudges (sender, what, item_id, created_at)
      select ada, 'todo', gen_random_uuid(), clock_timestamp() - interval '10 minutes' from generate_series(1, 30);
      perform set_config('request.jwt.claims', ada_claims, true);
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('project', weight_id);
      perform set_config('role', 'none', true);
      if got = 'too_many' then passed := passed + 1;
      else failures := array_append(failures, format('G13 The thirty-first nudge in an hour should be too many, got %L', got)); end if;
      delete from private.nudges where sender = ada;

      -- G14-G15. Cat is alone in her space, and cannot nudge about what is in someone else's.
      select id into strict cats_todo from public.todos where title = 'Cat’s own list';
      perform set_config('request.jwt.claims', cat_claims, true);
      perform set_config('role', 'authenticated', true);
      got := public.nudge_partner('todo', cats_todo);
      if got = 'alone' then passed := passed + 1;
      else failures := array_append(failures, format('G14 Someone alone in a space should get alone, got %L', got)); end if;
      begin
        perform public.nudge_partner('todo', original_id);
        failures := array_append(failures, 'G15 A nudge about another couple''s to-do should raise');
      exception when raise_exception then passed := passed + 1; end;

      -- G16-G19. What cannot be nudged about.
      perform set_config('request.jwt.claims', ada_claims, true);
      begin
        perform public.nudge_partner('comment', original_id);
        failures := array_append(failures, 'G16 An unknown kind of thing should raise');
      exception when raise_exception then passed := passed + 1; end;
      begin
        perform public.nudge_partner('todo', '00000000-0000-4000-8000-0000000007ff'::uuid);
        failures := array_append(failures, 'G17 A to-do that does not exist should raise');
      exception when raise_exception then passed := passed + 1; end;
      insert into public.todos (title) values ('Straight to the bin') returning id into binned;
      perform public.set_todo_removal(binned, true);
      begin
        perform public.nudge_partner('todo', binned);
        failures := array_append(failures, 'G18 A to-do in the recycle bin should raise');
      exception when raise_exception then passed := passed + 1; end;
      perform set_config('request.jwt.claims', '{}', true);
      begin
        perform public.nudge_partner('todo', original_id);
        failures := array_append(failures, 'G19 A caller without a signed-in person should be refused');
      exception when raise_exception then passed := passed + 1; end;
      perform set_config('role', 'none', true);
    end;

    -- W. Check the wording helpers directly so a failure identifies the individual format.
    for step in
      select * from (values
        ('W clip whitespace', private.clip('a' || E'\n' || '  b   c '), 'a b c'),
        ('W clip limit and ellipsis', private.clip(repeat('x', 200), 10), 'xxxxxxxxx…'),
        ('W plain whole number', private.plain_number(3), '3'),
        ('W plain decimal with trailing zero', private.plain_number(1.50), '1.5'),
        ('W plain whole number ending in zeros', private.plain_number(100), '100'),
        ('W plain fractional number', private.plain_number(0.25), '0.25'),
        ('W word unit', private.with_unit(3, 'sessions'), '3 sessions'),
        ('W currency prefix', private.with_unit(1850, '$'), '$1850'),
        ('W percent suffix', private.with_unit(40, '%'), '40%'),
        ('W empty unit', private.with_unit(5, ''), '5'),
        ('W short date', private.short_day(date '2026-11-27'), 'Nov 27'),
        ('W unknown person', private.name_of('00000000-0000-4000-8000-0000000007ff'::uuid), 'Your partner')
      ) as wording(label, actual, expected)
    loop
      if step.actual = step.expected then
        passed := passed + 1;
      else
        failures := array_append(failures, format('%s: expected %L, got %L', step.label, step.expected, step.actual));
      end if;
    end loop;
  exception when others then
    get stacked diagnostics error_context = pg_exception_context;
    failures := array_append(failures, 'Unexpected SQLSTATE ' || sqlstate || ': ' || sqlerrm || ' (' || error_context || ')');
  end;

  if array_length(failures, 1) is null then
    raise exception 'BABABOI NOTIFICATIONS TEST: all % checks passed. (Raised on purpose so every test row is rolled back.)', passed;
  else
    raise exception 'BABABOI NOTIFICATIONS TEST: % passed, % FAILED -> %', passed, array_length(failures, 1), array_to_string(failures, ' | ');
  end if;
end
$test$;
