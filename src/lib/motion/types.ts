/** Browser-safe DTOs. No database rows, provider payloads or credentials. */
export type DateRange = { start: string; endExclusive: string };
export type Availability = "retrieved" | "valid_empty";
export type Metric = { value: number | null; state: "observed" | "empty" | "ambiguous" | "unavailable" };

export type WearableDay = {
  date: string;
  dayStatus: "provisional" | "closed";
  observedAt: string;
  cutoffAt: string | null;
  sleepMinutes: Metric;
  sleepProcessing: "pending" | "processed" | "unknown";
  restingHeartRateBpm: Metric;
  hrvMilliseconds: Metric;
  exerciseAvailability: Availability;
};
export type Run = {
  id: string;
  date: string;
  startAt: string;
  endAt: string;
  distanceMeters: number | null;
  elapsedSeconds: number;
  activeSeconds: number | null;
  elapsedPaceSecondsPerKm: number | null;
};
export type WearableData = { historyStart: string | null; days: WearableDay[]; runs: Run[] };

export type LoadBasis = "total" | "per_hand" | "stack" | "bodyweight" | "assistance" | "unknown";
export type Exercise = {
  id: string; name: string; equipment: string; muscleGroups: string[]; loadConvention: string;
};
export type StrengthSession = { id: string; date: string; timezone: string; revision: number };
export type StrengthSet = {
  sessionId: string; position: number; exerciseId: string; reps: number;
  kind: "working" | "warmup"; loadStatus: "known" | "unknown";
  loadBasis: LoadBasis; equipmentKey: string; weight: number | null;
  unit: "kg" | "lb" | null; loadKg: number | null;
};
export type StrengthRecord = StrengthSet & {
  date: string; revision: number;
  metric?: "heaviest" | "heaviest_at_reps"; repTarget?: number | null;
};
export type StrengthData = {
  historyStart: string | null;
  exercises: Exercise[]; sessions: StrengthSession[]; sets: StrengthSet[];
  topSets: StrengthRecord[]; personalRecords: StrengthRecord[];
};

/** Full discovered history, assembled from requests of at most 366 civil dates. */
export type MotionHistory = MotionSnapshot & { historyComplete: { wearable: boolean; strength: boolean } };
export type SourceResult<T> =
  | { status: "fresh" | "stale"; readAt: string; data: T }
  | { status: "unavailable"; readAt: null; data: null };
export type CalendarDay = {
  date: string;
  wearableCoverage: "not_tracked" | "missing" | "provisional" | "closed" | "unavailable";
  runningSessions: number | null;
  strengthSessions: number | null;
  strengthCoverage: "log_only" | "unavailable";
};
export type MotionSnapshot = {
  version: 1; range: DateRange; timezone: "America/Detroit";
  wearable: SourceResult<WearableData>; strength: SourceResult<StrengthData>;
  calendar: CalendarDay[];
  running: { knownDistanceMeters: number | null; distanceComplete: boolean;
    elapsedPaceSecondsPerKm: number | null; paceSessionCount: number; sessionCount: number | null };
};
