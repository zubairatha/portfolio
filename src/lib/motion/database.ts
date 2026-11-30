import "server-only";
import postgres from "postgres";
import { SUPABASE_CA } from "./supabase-ca";
import { isWorkerRuntime } from "./worker-cache";

type Source = "wearable" | "strength";
const clients = new Map<Source, ReturnType<typeof postgres>>();
const projects = { wearable: "movtwmeigbwnlxtlrarf", strength: "esokybdptwkyqdosxtal" };

export async function querySource(source: Source, query: string, values: string[]): Promise<unknown> {
  const worker = isWorkerRuntime();
  let client = worker ? undefined : clients.get(source);
  if (!client) {
    let connection: string;
    if (worker) {
      // Hyperdrive owns origin TLS (pinned Supabase CA + verify-full). The
      // connection string below addresses only Cloudflare's internal binding.
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const { env } = getCloudflareContext();
      const binding = (env as unknown as Record<string, { connectionString?: string }>)[
        source === "wearable" ? "MOTION_WEARABLE_DB" : "MOTION_STRENGTH_DB"
      ];
      if (!binding?.connectionString) throw new Error("SOURCE_NOT_CONFIGURED");
      connection = binding.connectionString;
    } else {
      const configured = process.env[source === "wearable" ? "MOTION_WEARABLE_DATABASE_URL" : "MOTION_STRENGTH_DATABASE_URL"];
      if (!configured) throw new Error("SOURCE_NOT_CONFIGURED");
      const url = new URL(configured);
      // Pin the intended projects and reader role. Never accept admin credentials.
      if (url.protocol !== "postgresql:" || !/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) ||
          url.port !== "6543" || url.username !== `motion_reader.${projects[source]}` ||
          url.pathname !== "/postgres" || !url.password || url.search) throw new Error("INVALID_DATABASE_CONFIG");
      connection = configured;
    }
    client = postgres(connection, { ssl: worker ? false : { rejectUnauthorized: true, ca: SUPABASE_CA }, prepare: false,
      max: 1, idle_timeout: 20, connect_timeout: 5, max_lifetime: 300,
      // The reader roles also enforce these defaults at the database level.
      connection: worker ? {} : { application_name: "portfolio-motion", statement_timeout: 5000, default_transaction_read_only: true },
      onnotice: () => {},
    });
    if (!worker) clients.set(source, client);
  }
  // A single statement gives each source a consistent snapshot. No cross-project transaction.
  try {
    const rows = await client.unsafe(query, values);
    if (rows.length !== 1) throw new Error("INVALID_SOURCE_DATA");
    return rows[0].payload;
  } finally {
    // Worker sockets belong to one request; never reuse them across requests.
    if (worker) await client.end({ timeout: 1 }).catch(() => {});
  }
}
