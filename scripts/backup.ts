/**
 * Respaldo completo de la base a un archivo JSON.
 *
 *   npm run backup                 → backups/gymcore-AAAA-MM-DD-HHMM.json
 *   npm run backup -- C:/ruta      → guarda en esa carpeta
 *
 * Es el mismo archivo que descarga el dueño desde el panel (src/lib/backup.ts).
 * Complementa (no reemplaza) el point-in-time recovery del proveedor: es una
 * copia que vive fuera de la base y que se puede abrir y auditar sin herramientas.
 */
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

import { createBackup } from "../src/lib/backup";

const prisma = new PrismaClient();

async function main() {
  const dir = process.argv[2] ?? path.join(process.cwd(), "backups");
  fs.mkdirSync(dir, { recursive: true });

  const { file: name, json, tables, links } = await createBackup(prisma);

  // Primero a un temporal: si se corta a la mitad no queda un respaldo trunco.
  const file = path.join(dir, name);
  fs.writeFileSync(`${file}.tmp`, json, "utf8");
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
