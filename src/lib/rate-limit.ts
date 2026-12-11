import "server-only";

import { headers } from "next/headers";

import { prisma } from "./prisma";

/**
 * Límite de intentos para los endpoints públicos (kiosco de DNI, reserva online
 * y login). Sin esto, cualquiera puede probar números de documento uno tras otro
 * y averiguar quién es socio del gimnasio y si está al día.
 *
 * Los intentos se guardan en base y no en memoria: así el límite sigue valiendo
 * aunque la app corra en varias instancias (Vercel levanta una por request).
 */

export type Bucket = "checkin" | "booking" | "login" | "trial";

const LIMITS: Record<Bucket, { max: number; windowMin: number }> = {
  // Sólo se cuentan los intentos fallidos, y un DNI válido borra el contador:
  // en un kiosco compartido los check-ins correctos son muchos y legítimos.
  //
  // El umbral está calibrado para que un humano que tipea mal no llegue nunca
  // (serían 25 documentos inexistentes en 10 minutos desde la misma IP) pero un
  // script que barre números quede frenado en seco: 150 pruebas por hora contra
  // un espacio de millones de documentos no sirve para nada.
  //
  // Si aun así el kiosco queda bloqueado, recepción siempre puede registrar la
  // asistencia a mano desde el panel.
  checkin: { max: 25, windowMin: 10 },
  booking: { max: 20, windowMin: 10 },
  login: { max: 6, windowMin: 15 },
  // Pedidos de clase de prueba desde el sitio: acá cuenta cada envío.
  trial: { max: 5, windowMin: 60 },
};

/** IP del visitante, según los headers que agrega el proxy/CDN. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return h.get("x-real-ip") ?? "desconocida";
}

/**
 * ¿Se pasó del límite? No registra nada: se consulta antes de procesar.
 */
export async function isRateLimited(bucket: Bucket, key: string) {
  const { max, windowMin } = LIMITS[bucket];
  const since = new Date(Date.now() - windowMin * 60_000);

  const hits = await prisma.rateLimitHit.count({
    where: { bucket, key, createdAt: { gte: since } },
  });

  return { limited: hits >= max, remaining: Math.max(max - hits, 0), windowMin };
}

/** Registra un intento fallido y limpia los vencidos cada tanto. */
export async function recordFailure(bucket: Bucket, key: string) {
  await prisma.rateLimitHit.create({ data: { bucket, key } });

  // Limpieza oportunista: 1 de cada 20 registros borra lo viejo, así no hace
  // falta un cron para que la tabla no crezca sin control.
  if (Math.random() < 0.05) {
    await prisma.rateLimitHit.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } },
    });
  }
}

/** Borra los intentos de una clave: se llama tras un intento exitoso. */
export async function clearFailures(bucket: Bucket, key: string) {
  await prisma.rateLimitHit.deleteMany({ where: { bucket, key } });
}

export const TOO_MANY_ATTEMPTS =
  "Demasiados intentos seguidos. Esperá unos minutos o pedí ayuda en recepción.";
