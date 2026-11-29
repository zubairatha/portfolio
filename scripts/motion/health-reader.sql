-- Provision on personal-health-sync ONLY (movtwmeigbwnlxtlrarf).
-- No password or login is enabled by this script. Apply once after reviewing docs/motion.md.
begin;
create role motion_reader nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema health_private to motion_reader;
grant select (day,day_status,observed_at,cutoff_at,sleep_minutes,resting_heart_rate_bpm,hrv_milliseconds,availability)
  on health_private.daily_activity to motion_reader;
grant select (record_id,day,start_time,end_time,source_record,exercise_type) on health_private.workouts to motion_reader;
grant select (day,source_record) on health_private.sleep_sessions to motion_reader;
create policy motion_read_days on health_private.daily_activity for select to motion_reader using (true);
create policy motion_read_workouts on health_private.workouts for select to motion_reader using (true);
create policy motion_read_sleep on health_private.sleep_sessions for select to motion_reader using (true);
alter role motion_reader set default_transaction_read_only = on;
alter role motion_reader set statement_timeout = '5s';
commit;
