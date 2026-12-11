/**
 * Respaldo completo de la base a un archivo JSON.
 *
 *   npm run backup                 → backups/gymcore-AAAA-MM-DD.json
 *   npm run backup -- C:/ruta      → guarda en esa carpeta
 *
 * Complementa (no reemplaza) el point-in-time recovery del proveedor: es una
 * copia que vive fuera de la base y que se puede abrir y auditar sin herramientas.
 */
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

const prisma = new PrismaClient();

async function main() {
  const dir = process.argv[2] ?? path.join(process.cwd(), "backups");
  fs.mkdirSync(dir, { recursive: true });

  const [
    gyms,
    users,
    members,
    plans,
    memberships,
    payments,
    classes,
    sessions,
    bookings,
    attendances,
  ] = await Promise.all([
    prisma.gym.findMany(),
    // Los hashes de contraseña no se respaldan: si hay que restaurar, se
    // reasignan con `npm run reset-password`.
    prisma.user.findMany({
      select: {
        id: true, gymId: true, email: true, name: true, role: true,
        phone: true, bio: true, avatarUrl: true, active: true, createdAt: true,
      },
    }),
    prisma.member.findMany(),
    prisma.plan.findMany(),
    prisma.membership.findMany(),
    prisma.payment.findMany(),
    prisma.gymClass.findMany(),
    prisma.classSession.findMany(),
    prisma.booking.findMany(),
    prisma.attendance.findMany(),
  ]);

  const data = {
    meta: {
      generatedAt: new Date().toISOString(),
      schema: "gymcore-1",
    },
    gyms,
    users,
    members,
    plans,
    memberships,
    payments,
    classes,
    sessions,
    bookings,
    attendances,
  };

  const stamp = new Date().toISOString().slice(0, 10);
  const file = path.join(dir, `gymcore-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");

  const kb = (fs.statSync(file).size / 1024).toFixed(0);
  console.log(`\n✅ Respaldo guardado en ${file} (${kb} KB)\n`);
  console.log(
    `   ${members.length} socios · ${memberships.length} cuotas · ${payments.length} pagos · ${attendances.length} asistencias\n`,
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
