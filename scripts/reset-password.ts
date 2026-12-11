/**
 * Reinicia la contraseña de un usuario del panel desde la línea de comandos.
 *
 *   npm run reset-password -- dueno@ironhouse.com
 *   npm run reset-password -- dueno@ironhouse.com MiNuevaClave123
 *
 * Es la salida de emergencia cuando el dueño se queda afuera del sistema: no
 * depende de que haya un servidor de correo configurado. Para el resto del
 * equipo, el dueño puede cambiar contraseñas desde Panel → Equipo.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const prisma = new PrismaClient();

function generatePassword() {
  // Sin caracteres ambiguos (l, 1, O, 0) para poder dictarla por teléfono.
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.randomFillSync(new Uint32Array(14)))
    .map((n) => alphabet[n % alphabet.length])
    .join("");
}

async function main() {
  const [emailArg, passwordArg] = process.argv.slice(2);

  if (!emailArg) {
    const users = await prisma.user.findMany({
      select: { email: true, name: true, role: true, active: true },
      orderBy: { role: "asc" },
    });

    console.log("\nIndicá el email del usuario:\n");
    console.log("  npm run reset-password -- <email> [contraseña]\n");
    console.log("Usuarios cargados:\n");
    for (const u of users) {
      console.log(`  ${u.email.padEnd(32)} ${u.name} (${u.role}${u.active ? "" : ", bloqueado"})`);
    }
    console.log("");
    return;
  }

  const email = emailArg.trim().toLowerCase();
  const user = await prisma.user.findFirst({ where: { email } });

  if (!user) {
    console.error(`\n❌ No hay ningún usuario con el email "${email}".\n`);
    process.exitCode = 1;
    return;
  }

  const password = passwordArg ?? generatePassword();
  if (password.length < 8) {
    console.error("\n❌ La contraseña debe tener al menos 8 caracteres.\n");
    process.exitCode = 1;
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(password, 10), active: true },
  });

  console.log(`\n✅ Contraseña actualizada para ${user.name} (${user.email}）\n`);
  console.log(`   Nueva contraseña:  ${password}\n`);
  console.log("   Pedile que la cambie desde Panel → Equipo después de entrar.\n");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
