import { prisma } from "@/lib/prisma";
import { memberQrPng } from "@/lib/qr";

/**
 * Imagen del carnet QR para los correos (los clientes de mail no muestran
 * imágenes incrustadas como data URL). Sólo responde si el código existe:
 * quien conoce el código ya tiene el carnet, así que no expone nada nuevo.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // QR de muestra para los correos de prueba del panel.
  if (token === "ejemplo") {
    return new Response(new Uint8Array(await memberQrPng("ejemplo")), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
    });
  }
  const member = await prisma.member.findUnique({
    where: { qrToken: token },
    select: { qrToken: true },
  });
  if (!member) return new Response("No encontrado", { status: 404 });

  const png = await memberQrPng(member.qrToken);
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
