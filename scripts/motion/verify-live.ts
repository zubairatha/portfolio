/** Opt-in restricted-reader verification. Never print rows, credentials or driver errors. */
import { loadEnvConfig } from "@next/env";
import { querySource } from "../../src/lib/motion/database";
import { WEARABLE_QUERY, STRENGTH_QUERY } from "../../src/lib/motion/queries";
import { normalizeWearable } from "../../src/lib/motion/normalize";
import { normalizeStrength } from "../../src/lib/motion/strength";
import { addDays, todayInDetroit } from "../../src/lib/motion/range";

async function main() {
loadEnvConfig(process.cwd());
const range = [addDays(todayInDetroit(), -29), addDays(todayInDetroit(), 1)];
let failed = false;
for (const source of ["wearable", "strength"] as const) {
  try {
    const schema = source === "wearable" ? "health_private" : "strength";
    const table = source === "wearable" ? "daily_activity" : "sessions";
    const metadata = await querySource(source, `select jsonb_build_object(
      'role',current_user,'readOnly',current_setting('transaction_read_only'),
      'canWrite',has_table_privilege(current_user,'${schema}.${table}','INSERT,UPDATE,DELETE'),
      'bypass',(select rolbypassrls from pg_roles where rolname=current_user),
      'canReadNotes',${source === "strength" ? "has_column_privilege(current_user,'strength.sessions','notes','SELECT')" : "false"}
    ) as payload`, []) as Record<string, unknown>;
    if (metadata.role !== "motion_reader" || metadata.readOnly !== "on" || metadata.canWrite || metadata.bypass || metadata.canReadNotes) throw new Error("READER_PRIVILEGE_CHECK_FAILED");
    const payload = await querySource(source, source === "wearable" ? WEARABLE_QUERY : STRENGTH_QUERY, range);
    if (source === "wearable") normalizeWearable(payload); else normalizeStrength(payload);
    console.log(`${source}: restricted login, read-only mode, denied writer privileges and live DTO validation passed`);
  } catch (error) {
    failed = true;
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "VALIDATION_OR_CONFIG";
    console.log(`${source}: verification failed (${/^[A-Z0-9_]+$/.test(code) ? code : "SOURCE_ERROR"})`);
  }
}
process.exit(failed ? 1 : 0);
}
void main().catch(() => { console.log("Live verification failed before source checks"); process.exit(1); });
