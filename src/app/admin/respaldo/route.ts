import { requireUser } from "@/lib/auth";
import { createBackup } from "@/lib/backup";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const CHUNK = 256 * 1024;

/** Descarga de toda la base. Sólo el dueño. */
export async function GET() {
  const session = await requireUser(["OWNER"]);

  // La sesión dura 12 h aunque al usuario lo bloqueen; para llevarse la base
  // entera se vuelve a mirar el permiso en el momento.
  const owner = await prisma.user.findFirst({
    where: { id: session.id, role: "OWNER", active: true, canLogin: true },
    select: { id: true },
  });
  if (!owner) return new Response("Sin permiso", { status: 403 });

  const { file, json } = await createBackup(prisma);

  // En partes: Vercel corta en 4,5 MB las respuestas que van de una sola vez,
  // y con fotos el respaldo lo pasa.
  const bytes = new TextEncoder().encode(json);
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(sent, sent + CHUNK));
      sent += CHUNK;
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
