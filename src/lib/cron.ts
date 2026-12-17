import "server-only";

import { timingSafeEqual } from "node:crypto";

/** El cron de Vercel manda `Authorization: Bearer $CRON_SECRET`. Sin CRON_SECRET, no corre. */
export function cronAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return Boolean(secret) && auth.length === expected.length && timingSafeEqual(auth, expected);
}
