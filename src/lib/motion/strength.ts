import { array, integer, numberOrNull, object, oneOf, text } from "./normalize";
import { civilDate as civilDateValue } from "./range";
import type { StrengthData, StrengthRecord, StrengthSet } from "./types";

function set(value: unknown): StrengthSet {
  const row = object(value);
  const loadStatus = oneOf(row.loadStatus, ["known", "unknown"]);
  const weight = numberOrNull(row.weight), loadKg = numberOrNull(row.loadKg);
  const unit = row.unit === null ? null : oneOf(row.unit, ["kg", "lb"]);
  const loadBasis = oneOf(row.loadBasis, ["total", "per_hand", "stack", "bodyweight", "assistance", "unknown"]);
  if (loadStatus === "known" ? weight === null || loadKg === null || unit === null || loadBasis === "unknown" :
    weight !== null || loadKg !== null || unit !== null) throw new Error("INVALID_SOURCE_DATA");
  return { sessionId: text(row.sessionId), position: integer(row.position), exerciseId: text(row.exerciseId),
    reps: integer(row.reps), kind: oneOf(row.kind, ["working", "warmup"]), loadStatus, loadBasis,
    equipmentKey: text(row.equipmentKey), weight, unit, loadKg };
}
function record(value: unknown, pr: boolean): StrengthRecord {
  const row = object(value), item = set(value);
  if (item.kind !== "working" || item.loadStatus !== "known" || !["total", "per_hand", "stack"].includes(item.loadBasis)) throw new Error("INVALID_SOURCE_DATA");
  const result: StrengthRecord = { ...item, date: civilDateValue(row.date), revision: integer(row.revision) };
  if (pr) {
    result.metric = oneOf(row.metric, ["heaviest", "heaviest_at_reps"]);
    result.repTarget = row.repTarget === null ? null : integer(row.repTarget);
    if (result.metric === "heaviest" ? result.repTarget !== null : result.repTarget !== item.reps) throw new Error("INVALID_SOURCE_DATA");
  }
  return result;
}
export function normalizeStrength(input: unknown): StrengthData {
  const data = object(input);
  return {
    historyStart: data.historyStart == null ? null : civilDateValue(data.historyStart),
    exercises: array(data.exercises, 2000).map(value => {
      const row = object(value);
      return { id: text(row.id), name: text(row.name), equipment: text(row.equipment),
        muscleGroups: array(row.muscleGroups, 100).map(text), loadConvention: text(row.loadConvention) };
    }),
    sessions: array(data.sessions).map(value => {
      const row = object(value);
      return { id: text(row.id), date: civilDateValue(row.date), timezone: text(row.timezone), revision: integer(row.revision) };
    }),
    sets: array(data.sets).map(set),
    topSets: array(data.topSets).map(value => record(value, false)),
    personalRecords: array(data.personalRecords).map(value => record(value, true)),
  };
}
