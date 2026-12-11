import { CheckInKiosk } from "@/components/check-in-kiosk";
import { getGym } from "@/lib/gym";

export const dynamic = "force-dynamic";

export const metadata = { title: "Registrar asistencia" };

export default async function CheckInPage() {
  const gym = await getGym();
  return <CheckInKiosk gymName={gym.name} />;
}
