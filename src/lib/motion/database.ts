import "server-only";
import postgres from "postgres";
import { SUPABASE_CA } from "./supabase-ca";

type Source = "wearable" | "strength";
const clients = new Map<Source, ReturnType<typeof postgres>>();
const projects = { wearable: "movtwmeigbwnlxtlrarf", strength: "esokybdptwkyqdosxtal" };

export async function querySource(source: Source, query: string, values: string[]): Promise<unknown> {
  let client = clients.get(source);
  if (!client) {
    const connection = process.env[source === "wearable" ? "MOTION_WEARABLE_DATABASE_URL" : "MOTION_STRENGTH_DATABASE_URL"];
    if (!connection) throw new Error("SOURCE_NOT_CONFIGURED");
    const url = new URL(connection);
    // Pin the intended projects and reader role. Never accept ingestion/admin credentials.
    if (url.protocol !== "postgresql:" || !/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) ||
        url.port !== "6543" || url.username !== `motion_reader.${projects[source]}` ||
        url.pathname !== "/postgres" || !url.password || url.search) throw new Error("INVALID_DATABASE_CONFIG");
    client = postgres(connection, { ssl: { rejectUnauthorized: true, ca: SUPABASE_CA }, prepare: false,
      max: 1, idle_timeout: 20, connect_timeout: 5, max_lifetime: 300,
      connection: { application_name: "portfolio-motion", statement_timeout: 5000, default_transaction_read_only: true },
      onnotice: () => {},
    });
    clients.set(source, client);
  }
  // A single statement gives each source a consistent snapshot. No cross-project transaction.
  const rows = await client.unsafe(query, values);
  if (rows.length !== 1) throw new Error("INVALID_SOURCE_DATA");
  return rows[0].payload;
}
