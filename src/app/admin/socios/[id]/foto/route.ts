import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { prisma } from "@/lib/prisma";

/** Foto del alumno, sólo para el equipo con sesión iniciada. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const { id } = await params;

  const photo = await prisma.memberPhoto.findFirst({
    where: { memberId: id, member: { gymId: gym.id } },
  });
  if (!photo) return new Response("Sin foto", { status: 404 });

  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.mime,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
