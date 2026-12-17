import { cronAuthorized } from "@/lib/cron";
import { runEmailAutomations } from "@/lib/email-automations";
import { getGym } from "@/lib/gym";

export const dynamic = "force-dynamic";
// Por Gmail salen de a uno: con muchos avisos juntos, 60 s no alcanzan.
export const maxDuration = 300;

/**
 * Avisos automáticos del día. Lo llama el cron de Vercel (vercel.json) con
 * `Authorization: Bearer $CRON_SECRET`. Sin CRON_SECRET configurado, no corre.
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const gym = await getGym();
  const summary = await runEmailAutomations(gym);
  return Response.json({
    sent: summary.sent,
    simulated: summary.simulated,
    failed: summary.failed,
    noEmail: summary.noEmail,
  });
}
