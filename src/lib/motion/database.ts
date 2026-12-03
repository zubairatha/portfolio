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
      // Every projection returns one builtin JSONB value; no array-type discovery.
      fetch_types: !worker,
      // The reader roles also enforce these defaults at the database level.
      connection: worker ? {} : { application_name: "portfolio-motion", statement_timeout: 5000, default_transaction_read_only: true },
      onnotice: () => {},
    });
    if (!worker) clients.set(source, client);
  }
  // A single statement gives each source a consistent snapshot. No cross-project transaction.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const pending = client.unsafe(query, values);
    const rows = worker ? await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("MOTION_READ_TIMEOUT"), { code: "MOTION_READ_TIMEOUT" })), 7000);
    })]) : await pending;
    if (rows.length !== 1) throw new Error("INVALID_SOURCE_DATA");
    return rows[0].payload;
  } catch (error) {
    // Diagnostic metadata only: never log driver messages, SQL, parameters or URLs.
    if (worker) {
      const code = (error as { code?: unknown })?.code;
      console.error("MOTION_DATABASE_ERROR", source, typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code) ? code : "UNKNOWN");
    }
    throw new Error("MOTION_SOURCE_UNAVAILABLE");
  } finally {
    if (timer) clearTimeout(timer);
    // Finish request-owned sockets without holding the response open for teardown.
    if (worker) {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      getCloudflareContext().ctx.waitUntil(client.end({ timeout: 0 }).catch(() => {}));
    }
  }
}
