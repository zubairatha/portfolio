/** Local experiment only. No imports from Next, database configuration or live readers. */
export const MAX_AGE = 86_400_000;
export const MAX_BYTES = 1_000_000; // Match existing cache cap conservatively, measured as UTF-8.
export type Source = "wearable" | "strength";
export type Ticket = { epoch: string; generation: number; attempt: number };
export type Prepared = { ticket: Ticket; readAt: string; publishedAt: string; body: string };
export type State = { epoch: string; generation: number; attempt: number; seen: string[]; current?: Prepared };
export function initial(): State { return { epoch: crypto.randomUUID(), generation: 0, attempt: 0, seen: [] }; }
export function notify(state: State, event: string): boolean {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(event)) throw new Error("INVALID_EVENT");
  if (state.seen.includes(event)) return false;
  state.seen = [...state.seen.slice(-255), event];
  state.generation++;
  return true;
}
export function begin(state: State): Ticket {
  return { epoch: state.epoch, generation: state.generation, attempt: ++state.attempt };
}
/** Validation belongs before publication; a caller must supply a strict DTO validator.
 * Every generation uses a fresh full-history read, bypassing the request TTL caches.
 * Never treat notification timestamps as source read timestamps.
 */
export function publish(state: State, ticket: Ticket, source: Source, data: unknown,
  readAt: string, now: number, validate: (source: Source, data: unknown) => boolean): boolean {
  if (ticket.epoch !== state.epoch || ticket.generation !== state.generation || ticket.attempt !== state.attempt) return false;
  if (state.current?.ticket.epoch === ticket.epoch && state.current.ticket.attempt >= ticket.attempt) return false;
  const age = now - Date.parse(readAt);
  if (!Number.isFinite(age) || age < 0 || age > MAX_AGE || !validate(source, data)) throw new Error("INVALID_SNAPSHOT");
  const publishedAt = new Date(now).toISOString();
  const body = JSON.stringify({ version: 1, source, historyComplete: true, readAt, publishedAt, data });
  if (new TextEncoder().encode(body).byteLength > MAX_BYTES) throw new Error("SNAPSHOT_TOO_LARGE");
  state.current = { ticket, readAt, publishedAt, body };
  return true;
}
export function serve(state: State, now: number): Response {
  const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow",
    "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  const current = state.current, age = current ? now - Date.parse(current.readAt) : Infinity;
  if (!current || age < 0 || age > MAX_AGE) return new Response('{"status":"unavailable"}', { status: 503, headers });
  // No generation, JSON parsing, serialization, database access or timestamp renewal.
  return new Response(current.body, { headers });
}
