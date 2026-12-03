/** Fixed, parameterized projections. Do not add raw JSON, notes or provenance. */
export const WEARABLE_QUERY = `
with days as (
  select day, day_status, observed_at, cutoff_at, sleep_minutes,
    resting_heart_rate_bpm, hrv_milliseconds, availability
  from health_private.daily_activity where day >= $1::date and day < $2::date
  order by day limit 367
), runs as (
  select record_id, day, start_time, end_time,
    source_record->'exercise'->'metricsSummary'->'distanceMillimeters' as distance,
    source_record->'exercise'->>'activeDuration' as active_duration
  from health_private.workouts
  where day >= $1::date and day < $2::date and exercise_type in ('RUNNING', 'TREADMILL')
  order by start_time, record_id limit 10001
), sleep_processing as (
  select day, case
    when bool_or(source_record->'sleep'->'metadata'->>'processed' = 'false') then 'pending'
    when bool_and(coalesce(source_record->'sleep'->'metadata'->>'processed' = 'true',false)) then 'processed'
    else 'unknown' end as status
  from health_private.sleep_sessions where day >= $1::date and day < $2::date group by day
)
select jsonb_build_object(
  'historyStart',(select min(day) from health_private.daily_activity),
  'days', coalesce((select jsonb_agg(jsonb_build_object(
    'date',day,'dayStatus',day_status,'observedAt',observed_at,'cutoffAt',cutoff_at,
    'sleepMinutes',sleep_minutes,'sleepProcessing',coalesce((select status from sleep_processing p where p.day=days.day),'unknown'),
    'restingHeartRateBpm',resting_heart_rate_bpm,'hrvMilliseconds',hrv_milliseconds,
    'sleepAvailability',availability->'sleep'->>'status',
    'rhrAvailability',availability->'daily-resting-heart-rate'->>'status',
    'hrvAvailability',availability->'daily-heart-rate-variability'->>'status',
    'exerciseAvailability',availability->'exercise'->>'status'
  ) order by day) from days),'[]'::jsonb),
  'runs', coalesce((select jsonb_agg(jsonb_build_object(
    'id',record_id,'date',day,'startAt',start_time,'endAt',end_time,
    'distanceMillimeters',distance,'activeDuration',active_duration
  ) order by start_time,record_id) from runs),'[]'::jsonb)
) as payload`;

// One fixed JSON projection shared by sets and the database-derived PR/top-set views.
const setFields = `'sessionId',session_id,'position',position,'exerciseId',exercise_id,
  'reps',reps,'kind',kind,'loadStatus',load_status,'loadBasis',load_basis,
  'equipmentKey',equipment_key,'weight',weight,'unit',unit,'loadKg',load_kg`;

export const STRENGTH_QUERY = `
with sessions as (
  select id,workout_date,timezone,revision from strength.sessions
  where workout_date >= $1::date and workout_date < $2::date
  order by workout_date,id limit 10001
), sets as (
  select t.session_id,t.position,t.exercise_id,t.reps,t.kind,t.load_status,t.load_basis,
    t.equipment_key,t.weight,t.unit,t.load_kg
  from strength.sets t join sessions s on s.id=t.session_id
  order by t.session_id,t.position limit 10001
), tops as (
  select * from strength.session_top_sets
  where workout_date >= $1::date and workout_date < $2::date
  order by workout_date,session_id,exercise_id,load_basis,equipment_key limit 10001
), prs as (
  select * from strength.personal_records
  order by exercise_id,load_basis,equipment_key,metric,rep_target nulls first limit 10001
), exercises as (
  select id,canonical_name,equipment,muscle_groups,load_convention from strength.exercises
  order by canonical_name,id limit 2001
)
select jsonb_build_object(
  'historyStart',(select min(workout_date) from strength.sessions),
  'exercises',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',canonical_name,
    'equipment',equipment,'muscleGroups',muscle_groups,'loadConvention',load_convention)
    order by canonical_name,id) from exercises),'[]'::jsonb),
  'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',id,'date',workout_date,
    'timezone',timezone,'revision',revision) order by workout_date,id) from sessions),'[]'::jsonb),
  'sets',coalesce((select jsonb_agg(jsonb_build_object(${setFields}) order by session_id,position) from sets),'[]'::jsonb),
  'topSets',coalesce((select jsonb_agg(jsonb_build_object(${setFields},'date',workout_date,'revision',revision)
    order by workout_date,session_id,exercise_id,load_basis,equipment_key) from tops),'[]'::jsonb),
  'personalRecords',coalesce((select jsonb_agg(jsonb_build_object(${setFields},'date',workout_date,
    'revision',revision,'metric',metric,'repTarget',rep_target)
    order by exercise_id,load_basis,equipment_key,metric,rep_target nulls first) from prs),'[]'::jsonb)
) as payload`;
