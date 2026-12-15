/**
 * Next lo ejecuta una vez al arrancar el servidor, antes de atender pedidos.
 *
 * Vercel corre en UTC (y no deja configurar la variable TZ en su panel): sin
 * esto, un turno cargado a las 19:00 quedaba a las 16:00, y desde las 21:00 el
 * sistema ya creía estar en el día siguiente. Todo el código arma las fechas
 * con la hora local del servidor, así que se fija acá la de Argentina.
 */
export async function register() {
  process.env.TZ = "America/Argentina/Buenos_Aires";
  const offset = new Date().getTimezoneOffset();
  if (offset === 180) console.log("[hora] servidor en hora argentina");
  else console.error(`[hora] NO se pudo fijar la hora argentina (desfase ${offset} min)`);
}
