import { Prisma, type PrismaClient } from "@prisma/client";

/**
 * Respaldo completo de la base. Lo usan `npm run backup` y el botón del panel.
 *
 * Recorre TODOS los modelos del esquema: una tabla nueva entra sola, sin tocar
 * este archivo. Las fotos y los comprobantes van en base64 ({ "$base64": "…" }).
 */

/** Contadores de intentos del kiosco y del login: no sirven en un respaldo. */
const SKIP = new Set(["RateLimitHit"]);

/**
 * Los hashes de contraseña no se respaldan: si hay que restaurar, se reasignan
 * con `npm run reset-password`.
 */
const SECRET_FIELDS: Record<string, string[]> = { User: ["passwordHash"] };

type Row = Record<string, unknown>;

function clean(model: string, row: Row): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (SECRET_FIELDS[model]?.includes(key)) continue;
    out[key] = value instanceof Uint8Array ? { $base64: Buffer.from(value).toString("base64") } : value;
  }
  return out;
}

/** Fecha y hora de Argentina para el nombre, corra donde corra. */
function fileName(now: Date) {
  const stamp = now
    .toLocaleString("sv-SE", {
      timeZone: "America/Argentina/Buenos_Aires",
      dateStyle: "short",
      timeStyle: "short",
    })
    .replace(" ", "-")
    .replace(":", "");
  return `gymcore-${stamp}.json`;
}

export async function createBackup(prisma: PrismaClient) {
  const models = Prisma.dmmf.datamodel.models.map((m) => m.name).filter((m) => !SKIP.has(m));
  const tables: Record<string, Row[]> = {};
  // Relaciones muchos a muchos (tablas ocultas de Prisma, ej. _PlanDisciplines).
  const links: Record<string, Row[]> = {};

  // Una sola transacción: todas las tablas se leen en el mismo instante.
  await prisma.$transaction(
    async (tx) => {
      for (const model of models) {
        const key = model.charAt(0).toLowerCase() + model.slice(1);
        const delegate = (tx as unknown as Record<string, { findMany: () => Promise<Row[]> }>)[key];
        tables[key] = (await delegate.findMany()).map((r) => clean(model, r));
      }
      const hidden = await tx.$queryRaw<{ name: string }[]>`
        SELECT table_name::text AS name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name LIKE '\\_%' AND table_name <> '_prisma_migrations'
        ORDER BY 1`;
      for (const { name } of hidden)
        links[name] = await tx.$queryRawUnsafe<Row[]>(`SELECT * FROM "${name.replace(/"/g, '""')}"`);
    },
    { isolationLevel: "RepeatableRead", maxWait: 30_000, timeout: 240_000 },
  );

  const now = new Date();
  const data = { meta: { generatedAt: now.toISOString(), schema: "gymcore-2" }, tables, links };
  return { file: fileName(now), json: JSON.stringify(data, null, 2), tables, links };
}
