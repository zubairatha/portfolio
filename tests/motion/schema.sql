-- Synthetic fixture for the external read contracts, not an application migration.
create role anon;
create role authenticated;
create schema health_private;
create table health_private.daily_activity(day date primary key,day_status text,observed_at timestamptz,cutoff_at timestamptz,
  sleep_minutes numeric,resting_heart_rate_bpm numeric,hrv_milliseconds numeric,availability jsonb);
create table health_private.workouts(record_id text,day date,start_time timestamptz,end_time timestamptz,source_record jsonb,exercise_type text);
create table health_private.sleep_sessions(day date,source_record jsonb);
create schema strength;
create table strength.exercises(id text primary key,canonical_name text,equipment text,muscle_groups text[],load_convention text);
create table strength.sessions(id text primary key,workout_date date,timezone text,revision int,source text,source_id text,notes text,original_input text);
create table strength.sets(session_id text,position int,exercise_id text,reps int,kind text,load_status text,load_basis text,
  equipment_key text,weight numeric,unit text,load_kg numeric,original_load text,load_metadata jsonb,provenance jsonb);
create table strength.session_revisions(payload jsonb);
create view strength.exercise_history with (security_invoker=true) as
select t.*,s.workout_date,s.timezone,s.revision,s.source,s.source_id,e.canonical_name,e.equipment,e.load_convention
from strength.sets t join strength.sessions s on s.id=t.session_id join strength.exercises e on e.id=t.exercise_id;
create view strength.session_top_sets with (security_invoker=true) as
select * from (select h.*,row_number() over (partition by session_id,exercise_id,load_basis,equipment_key
order by load_kg desc,reps desc,position) as rank from strength.exercise_history h
where kind='working' and load_status='known' and load_basis in ('total','per_hand','stack')) r where rank=1;
create view strength.personal_records with (security_invoker=true) as
with eligible as (select * from strength.exercise_history where kind='working' and load_status='known' and load_basis in ('total','per_hand','stack')),
ranked as (
select e.*,'heaviest'::text as metric,null::int as rep_target,row_number() over
(partition by exercise_id,load_basis,equipment_key order by load_kg desc,reps desc,workout_date,session_id,position) as rank from eligible e
union all
select e.*,'heaviest_at_reps'::text,reps,row_number() over
(partition by exercise_id,load_basis,equipment_key,reps order by load_kg desc,workout_date,session_id,position) from eligible e)
select * from ranked where rank=1;
create view strength.daily_activity with (security_invoker=true) as select workout_date,timezone,count(*) as session_count from strength.sessions group by workout_date,timezone;
alter table health_private.daily_activity enable row level security;
alter table health_private.daily_activity force row level security;
alter table health_private.workouts enable row level security;
alter table health_private.workouts force row level security;
alter table health_private.sleep_sessions enable row level security;
alter table health_private.sleep_sessions force row level security;
alter table strength.sessions enable row level security;
alter table strength.sessions force row level security;
alter table strength.sets enable row level security;
alter table strength.sets force row level security;
alter table strength.exercises enable row level security;
alter table strength.exercises force row level security;
