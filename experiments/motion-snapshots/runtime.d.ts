// Minimal local adapter contract; no global application types or generated bindings.
declare module "cloudflare:workers" {
  export class DurableObject { constructor(ctx: unknown, env: unknown); }
}
