import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** Administrative invalidation credential, distinct from both database passwords. Never put it in client code. */
export function authorizeMotion(header: string | null): "authorized" | "unauthorized" | "unconfigured" {
  const expected = process.env.MOTION_READ_TOKEN;
  if (!expected || expected.length < 32) return "unconfigured";
  if (!header?.startsWith("Bearer ") || header.length > 1024) return "unauthorized";
  const supplied = header.slice(7);
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(supplied), hash(expected)) ? "authorized" : "unauthorized";
}
