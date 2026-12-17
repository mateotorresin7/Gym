import { runCampaigns } from "@/lib/campaigns";
import { cronAuthorized } from "@/lib/cron";
import { getGym } from "@/lib/gym";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Próxima tanda de los envíos en marcha. Lo llama el cron cada hora, de 10 a 20 h. */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  return Response.json(await runCampaigns(await getGym()));
}
