import "server-only";

import { cache } from "react";
import { prisma } from "./prisma";

/**
 * Gimnasio activo del request.
 *
 * Hoy el producto corre para un solo gimnasio, así que se resuelve el primero
 * (o el indicado por GYM_SLUG). Todo el modelo de datos ya está particionado por
 * gymId, de modo que para pasar a multi-tenant sólo hay que cambiar esta función
 * (por subdominio, path o el gymId de la sesión) sin tocar el resto del código.
 */
export const getGym = cache(async () => {
  const slug = process.env.GYM_SLUG;
  const gym = slug
    ? await prisma.gym.findUnique({ where: { slug } })
    : await prisma.gym.findFirst({ orderBy: { createdAt: "asc" } });

  if (!gym) {
    throw new Error(
      "No hay ningún gimnasio cargado. Ejecutá `npm run db:seed` para crear el inicial.",
    );
  }
  return gym;
});

export type Gym = Awaited<ReturnType<typeof getGym>>;
