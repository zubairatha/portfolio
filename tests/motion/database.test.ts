import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { WEARABLE_QUERY, STRENGTH_QUERY } from "../../src/lib/motion/queries";
import { normalizeWearable } from "../../src/lib/motion/normalize";
import { normalizeStrength } from "../../src/lib/motion/strength";
import { assembleMotion } from "../../src/lib/motion/assemble";

const root = `${process.cwd()}/`;
const parameters = ["2026-11-28", "2026-11-30"];

test("health SQL and reader permissions: private projections, forced RLS and no writes", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(`${root}tests/motion/schema.sql`, "utf8"));
    await db.query(`insert into health_private.daily_activity values
      ('2026-11-29','provisional','2026-11-29T20:00:00Z','2026-11-29T19:59:00Z',null,0,null,$1)`,
      [{ sleep: { status: "retrieved" }, "daily-resting-heart-rate": { status: "retrieved" },
        "daily-heart-rate-variability": { status: "valid_empty" }, exercise: { status: "retrieved" } }]);
    await db.query(`insert into health_private.workouts values ('run-a','2026-11-29','2026-11-29T10:00:00Z','2026-11-29T10:30:00Z',$1,'RUNNING')`,
      [{ exercise: { activeDuration: "1700s", metricsSummary: { distanceMillimeters: 5_000_000 } }, privateField: "DO_NOT_SERIALIZE" }]);
    await db.query(`insert into health_private.workouts values ('walk','2026-11-29','2026-11-29T12:00:00Z','2026-11-29T12:30:00Z',$1,'WALKING')`, [{}]);
    await db.query(`insert into health_private.workouts values ('treadmill','2026-11-29','2026-11-29T14:00:00Z','2026-11-29T14:20:00Z',$1,'TREADMILL')`,
      [{ exercise: { activeDuration: "1100s", metricsSummary: { distanceMillimeters: 2_000_000 } } }]);
    await db.query(`insert into health_private.workouts values ('treadmill-missing','2026-11-29','2026-11-29T15:00:00Z','2026-11-29T15:10:00Z',$1,'TREADMILL')`, [{}]);
    await db.query(`insert into health_private.sleep_sessions values ('2026-11-29',$1)`, [{ sleep: { metadata: { processed: false } } }]);
    await db.exec(await readFile(`${root}scripts/motion/health-reader.sql`, "utf8"));
    await db.exec("set role motion_reader");
    const result = await db.query<{ payload: unknown }>(WEARABLE_QUERY, parameters);
    const data = normalizeWearable(result.rows[0].payload);
    assert.equal(data.historyStart, '2026-11-29');
    assert.equal(data.runs.length, 3);
    assert.equal(data.runs[0].distanceMeters, 5000);
    assert.equal(data.runs[1].distanceMeters, 2000);
    assert.equal(data.runs[1].elapsedPaceSecondsPerKm, 600);
    assert.equal(data.runs[2].distanceMeters, null);
    assert.equal(data.runs[2].elapsedPaceSecondsPerKm, null);
    const snapshot = assembleMotion({ start: parameters[0], endExclusive: parameters[1] },
      { status: "fresh", readAt: "2026-11-29T20:00:00Z", data }, { status: "unavailable", readAt: null, data: null });
    assert.equal(snapshot.running.sessionCount, 3);
    assert.equal(snapshot.running.knownDistanceMeters, 7000);
    assert.equal(snapshot.running.elapsedPaceSecondsPerKm, 3000 / 7);
    assert.equal(snapshot.calendar.at(-1)?.runningSessions, 3);
    assert.equal(snapshot.running.distanceComplete, false);
    assert.equal(data.days[0].sleepProcessing, "pending");
    assert.ok(!JSON.stringify(data).includes("DO_NOT_SERIALIZE"));
    await assert.rejects(db.exec("delete from health_private.workouts"));
    await assert.rejects(db.exec("select * from strength.sessions"));
    await db.exec("reset role; set role anon");
    await assert.rejects(db.exec("select * from health_private.daily_activity"));
  } finally { await db.close(); }
});

test("strength SQL preserves comparison groups, all-time PRs, revisions and restricted session columns", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(`${root}tests/motion/schema.sql`, "utf8"));
    await db.exec(`insert into strength.exercises values ('press','Dumbbell press','dumbbells',array['Chest'],'Per hand');
      insert into strength.sessions values
        ('older','2026-11-19','America/Detroit',1,'notion','legacy','PRIVATE_NOTE','PRIVATE_INPUT'),
        ('current','2026-11-29','America/Detroit',2,'manual',null,'PRIVATE_NOTE','PRIVATE_INPUT');
      insert into strength.sets values
        ('older',1,'press',10,'working','known','per_hand','a',30,'kg',30,'PRIVATE_NOTATION','{}','{}'),
        ('current',1,'press',8,'working','known','per_hand','a',25,'kg',25,'PRIVATE_NOTATION','{}','{}'),
        ('current',2,'press',8,'working','known','total','b',60,'kg',60,'PRIVATE_NOTATION','{}','{}'),
        ('current',3,'press',5,'warmup','known','per_hand','a',100,'kg',100,'PRIVATE_NOTATION','{}','{}'),
        ('current',4,'press',10,'working','unknown','unknown','a',null,null,null,'PRIVATE_NOTATION','{}','{}');`);
    await db.exec(await readFile(`${root}scripts/motion/strength-reader.sql`, "utf8"));
    await db.exec("set role motion_reader");
    const query = () => db.query<{ payload: unknown }>(STRENGTH_QUERY, parameters);
    const data = normalizeStrength((await query()).rows[0].payload);
    assert.equal(data.historyStart, '2026-11-19');
    assert.equal(data.sessions.length, 1);
    assert.equal(data.sessions[0].revision, 2);
    assert.equal(data.sets.length, 4);
    assert.equal(data.topSets.length, 2);
    assert.ok(data.personalRecords.some(record => record.sessionId === "older" && record.loadBasis === "per_hand"));
    assert.ok(data.personalRecords.every(record => record.kind === "working" && record.loadStatus === "known"));
    assert.ok(!JSON.stringify(data).includes("PRIVATE_"));
    await assert.rejects(db.exec("select notes,original_input from strength.sessions"));
    await assert.rejects(db.exec("select * from strength.session_revisions"));
    await assert.rejects(db.exec("update strength.sets set reps=1"));
    await db.exec("reset role; update strength.sets set weight=20,load_kg=20 where session_id='older'; set role motion_reader");
    const corrected = normalizeStrength((await query()).rows[0].payload);
    assert.equal(corrected.personalRecords.find(record => record.metric === "heaviest" && record.loadBasis === "per_hand")?.sessionId, "current");
    await db.exec("reset role; set role authenticated");
    await assert.rejects(db.exec("select * from strength.personal_records"));
  } finally { await db.close(); }
});
