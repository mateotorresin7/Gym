import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { prisma } from "@/lib/prisma";

/** Comprobante adjunto de un gasto (se abre en el navegador). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const { id } = await params;

  const receipt = await prisma.expenseReceipt.findFirst({
    where: { expenseId: id, expense: { gymId: gym.id } },
  });
  if (!receipt) return new Response("Sin comprobante", { status: 404 });

  const filename = encodeURIComponent(receipt.filename);
  return new Response(new Uint8Array(receipt.data), {
    headers: {
      "Content-Type": receipt.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
