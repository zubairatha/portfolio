-- Provision on strength-training ONLY (esokybdptwkyqdosxtal).
-- Dedicated single-owner project: SELECT policies apply solely to the restricted SQL role.
-- No browser grants, password, login, schema exposure or writer permissions.
begin;
create role motion_reader nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema strength to motion_reader;
grant select (id,workout_date,timezone,revision,source,source_id) on strength.sessions to motion_reader;
-- Existing invoker views reference t.*; full set access is necessary, including notation/provenance.
-- The application projects only numeric/comparison fields and never returns that raw metadata.
grant select on strength.sets,strength.exercises to motion_reader;
grant select on strength.exercise_history,strength.session_top_sets,strength.personal_records,strength.daily_activity to motion_reader;
create policy motion_read_sessions on strength.sessions for select to motion_reader using (true);
create policy motion_read_sets on strength.sets for select to motion_reader using (true);
create policy motion_read_exercises on strength.exercises for select to motion_reader using (true);
alter role motion_reader set default_transaction_read_only = on;
alter role motion_reader set statement_timeout = '5s';
commit;
