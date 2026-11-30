/** Synthetic-only workerd adapter; deliberately absent from deployment configuration.
 * Internal DO methods are accessible only through the local test namespace.
 * No administrative HTTP route is exported by the Worker.
 */
import { begin, initial, notify, publish, serve, type State, type Ticket, type Source } from "./model";
import { DurableObject } from "cloudflare:workers";
type Storage = { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void> };
type Context = { storage: Storage; blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T> };
export class SyntheticSnapshots extends DurableObject {
  constructor(private context: Context, env: unknown) { super(context, env); }
  async fetch(request: Request) {
    const path = new URL(request.url).pathname;
    const input = request.method === "POST" ? await request.json() as { event: string; ticket: Ticket; source: Source; data: unknown; readAt: string } : null;
    return this.context.blockConcurrencyWhile(async () => {
      const state = await this.context.storage.get<State>("state") ?? initial();
      if (request.method === "GET" && path === "/snapshot") return serve(state, Date.now());
      let result: unknown;
      if (input && path === "/notify") result = notify(state, input.event);
      else if (input && path === "/begin") result = begin(state);
      else if (input && path === "/publish") result = publish(state, input.ticket, input.source, input.data, input.readAt, Date.now(),
        // Test schema only. This intentionally cannot validate/accept real source DTOs.
        (_, data) => !!data && typeof data === "object" && Object.keys(data).length === 1 &&
          "synthetic" in data && Array.isArray(data.synthetic) && data.synthetic.every(value => typeof value === "number" && Number.isFinite(value)));
      else return new Response(null, { status: 404 });
      await this.context.storage.put("state", state); // One atomic durable replacement.
      return Response.json(result);
    });
  }
}
type Namespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
const worker = {
  async fetch(request: Request, env: { SNAPSHOTS: Namespace }) {
    const match = /^\/motion-snapshots\/(wearable|strength)\.json$/.exec(new URL(request.url).pathname);
    if (!match) return new Response(null, { status: 404 });
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    const response = await env.SNAPSHOTS.get(env.SNAPSHOTS.idFromName(match[1])).fetch(new Request("https://private/snapshot"));
    return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
  },
};
export default worker;
