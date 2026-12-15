/**
 * Respaldo completo de la base a un archivo JSON.
 *
 *   npm run backup                 → backups/gymcore-AAAA-MM-DD-HHMM.json
 *   npm run backup -- C:/ruta      → guarda en esa carpeta
 *
 * Recorre TODOS los modelos del esquema: una tabla nueva entra sola, sin tocar
 * este archivo. Las fotos y los comprobantes van en base64 ({ "$base64": "…" }).
 *
 * Complementa (no reemplaza) el point-in-time recovery del proveedor: es una
 * copia que vive fuera de la base y que se puede abrir y auditar sin herramientas.
 */
import { Prisma, PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

const prisma = new PrismaClient();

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

async function main() {
  const dir = process.argv[2] ?? path.join(process.cwd(), "backups");
  fs.mkdirSync(dir, { recursive: true });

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
    { isolationLevel: "RepeatableRead", maxWait: 30_000, timeout: 300_000 },
  );

  const now = new Date();
  const data = { meta: { generatedAt: now.toISOString(), schema: "gymcore-2" }, tables, links };

  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const file = path.join(dir, `gymcore-${stamp}.json`);
  // Primero a un temporal: si se corta a la mitad no queda un respaldo trunco.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(`${file}.tmp`, file);

  const kb = (fs.statSync(file).size / 1024).toFixed(0);
  const all = { ...tables, ...links };
  const rows = Object.values(all).reduce((acc, t) => acc + t.length, 0);
  console.log(`\n✅ Respaldo guardado en ${file} (${kb} KB)\n`);
  console.log(`   ${Object.keys(all).length} tablas · ${rows} registros`);
  console.log(
    `   ${tables.member.length} alumnos · ${tables.membership.length} cuotas · ${tables.payment.length} pagos · ${tables.attendance.length} asistencias · ${tables.expense.length} gastos · ${tables.sale.length} ventas\n`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
