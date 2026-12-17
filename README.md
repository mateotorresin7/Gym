# GymCore

Plataforma de gestión integral para gimnasios: sitio público con reserva de clases,
kiosco de asistencia por DNI y panel administrativo para socios, membresías, turnos,
asistencias y cobros.

Stack: **Next.js 15 (App Router) · TypeScript · Prisma · PostgreSQL · Tailwind CSS 4**.

---

## Puesta en marcha (5 minutos)

### 1. Base de datos

Necesitás una base PostgreSQL. La opción más rápida y gratuita es
[Neon](https://neon.tech): creá un proyecto y copiá la connection string.
También sirven Supabase, Railway o un Postgres local.

### 2. Variables de entorno

Copiá `.env.example` a `.env` y completá:

```env
DATABASE_URL="postgresql://usuario:password@host:5432/gymcore?sslmode=require"
# La misma base, pero sin el pooler (en Neon: el host sin "-pooler").
# Las migraciones la necesitan porque usan locks que el pooler no soporta.
DIRECT_URL="postgresql://usuario:password@host:5432/gymcore?sslmode=require"
AUTH_SECRET="un-secreto-largo-y-aleatorio"
SEED_GYM_NAME="Warriors Chess"
SEED_OWNER_EMAIL="dueno@ironhouse.com"
SEED_OWNER_PASSWORD="admin1234"
```

Para generar el secreto:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 3. Crear las tablas y cargar datos de ejemplo

```bash
npm run setup
```

Equivale a `prisma generate` + `prisma migrate deploy` + `prisma db seed`. Crea el gimnasio,
el equipo, 4 planes, 6 clases con su grilla de turnos y 36 socios con distintos
estados de cuota, asistencias y reservas.

> Para un arranque **en limpio** (producción real, sin datos de ejemplo), corré
> `npm run db:deploy` y luego cargá el gimnasio y el usuario dueño a mano — o
> editá `prisma/seed.ts` dejando sólo el bloque del gimnasio y el usuario OWNER.
> Después, la base de socios se carga de una vez desde **Socios → Importar desde
> Excel**.

### 4. Levantar el proyecto

```bash
npm run dev
```

Abrí http://localhost:3000.

**Usuarios del seed** (contraseña: la de `SEED_OWNER_PASSWORD`):

| Rol | Email |
| --- | --- |
| Dueño | el de `SEED_OWNER_EMAIL` |
| Recepción | `recepcion@ironhouse.com` |
| Entrenadores | `lucia@` / `diego@` / `sofia@ironhouse.com` |

---

## Mapa de la aplicación

### Público

| Ruta | Qué hace |
| --- | --- |
| `/` | Landing: portada, disciplinas, próximos turnos, planes, instalaciones y contacto. Todo el contenido sale de la base. |
| `/clases` | Grilla de turnos de los próximos 14 días, con filtro por disciplina y cupos en vivo. El socio reserva con su DNI. |
| `/prueba` | **Pedido de clase de prueba**: datos de contacto, disciplina y (opcional) un turno de los próximos 14 días. Si deja email recibe la confirmación. Limitado a 5 pedidos por hora por IP y con campo trampa para bots. |
| `/checkin` | **Kiosco de asistencia.** Pantalla con teclado numérico para dejar en la tablet/PC de recepción. El socio ingresa su DNI, queda registrada la asistencia y se le avisa si la cuota está por vencer o vencida. |
| `/login` | Ingreso del staff. |
| `/pagar/[token]` | Página del link de pago: muestra el concepto y el importe y lleva a Mercado Pago. Al volver, confirma el pago con la API. |
| `/baja/[token]` | Baja de promociones (con botón de confirmación, para que los antivirus de correo no den de baja solos). |
| `/qr/[token]` | Imagen del carnet QR para los correos. |

### Panel (`/admin`)

| Ruta | Qué hace | Quién entra |
| --- | --- | --- |
| `/admin` | Resumen: socios activos / por vencer / vencidos, ingresos del mes, gráfico de asistencias, turnos de hoy, listas de cuotas por vencer y vencidas. | Todo el staff |
| `/admin/socios` | Listado con buscador (nombre, DNI, email, teléfono) y filtros por estado. | Todo el staff |
| `/admin/socios/nuevo` | Alta de socio, con opción de cobrar la primera cuota en el mismo paso. | Todo el staff |
| `/admin/socios/importar` | Importación masiva desde `.csv` o `.xlsx`: detecta las columnas solas, deja corregir el mapeo, muestra vista previa y reporta fila por fila lo que no pudo cargar. | Dueño y recepción |
| `/admin/socios/[id]` | Ficha completa: estado, saldo, renovación de cuota (con pago parcial), pagos a cuenta, **links de pago** (copiar, WhatsApp, correo), envío del carnet por mail, correos enviados, cobros sueltos, **cargos pendientes** (matrícula, indumentaria…), historial de cuotas y pagos, asistencias, reservas, edición de datos, suspensión. | Todo el staff |
| `/admin/turnos` | Agenda por día: cada turno con su lista de anotados; recepción puede **anotar socios a mano**, marcar presente/ausente, quitar reservas y cancelar la clase. | Todo el staff |
| `/admin/asistencias` | Asistencias del día (kiosco + manuales) y carga manual. | Todo el staff |
| `/admin/prueba` | **Clases de prueba**: interesados (desde la web o cargados en recepción), clase agendada, vino / no vino / no siguió (con motivo), embudo y tasa de conversión de los últimos 90 días. Cada ficha tiene WhatsApp, correo de seguimiento y **«Inscribir como alumno»**, que abre el alta con los datos ya cargados y deja al interesado como inscripto. Los interesados aparecen en la tarjeta de su turno en `/admin/turnos`. | Todo el staff |
| `/admin/clases` | Alta y edición de disciplinas + generador de grilla (repetir una clase X días de la semana durante N semanas). | Dueño y recepción |
| `/admin/pagos` | Caja: totales por medio de pago, **deudas** (alumnos con saldo pendiente) y detalle filtrable por fechas. Exporta a Excel. | Dueño y recepción |
| `/admin/ventas` | **Punto de venta**: carrito por producto y talle, cliente de mostrador o alumno, cobro (entra a la caja) o **a cuenta** (suma a la deuda del alumno). Ventas del mes con costo, ganancia bruta, margen y más vendidos; anular devuelve el stock y borra el cobro. | Dueño y recepción |
| `/admin/inventario` | **Inventario**: productos con precio, costo y margen, talles o modelos con stock propio (y precio propio opcional), alerta de reposición, ingresos de mercadería (que pueden cargarse también como gasto, categoría «Mercadería»), ajustes por conteo y últimos movimientos. | Dueño y recepción |
| `/admin/profesores` | **Profesores**: disciplinas que enseña cada uno, clases dadas y presentes por mes, y **liquidación** (por clase, sueldo mensual o por alumno presente). Pagar la liquidación la carga como gasto (categoría «Profesores»). Cada ficha muestra el horario semanal y los pagos anteriores. Un profesor puede no tener acceso al panel. | Dueño y recepción; cada entrenador ve sólo la suya («Mis clases») |
| `/admin/informes` | **Informes**: ventas e ingresos (hoy, semana, mes a la fecha, mes anterior, 30 días, año o período propio, comparado con el período anterior, el mismo del año pasado u otro), alumnos (altas por mes, activos mes a mes, bajas, no renovaron, cómo llegaron, quiénes recomendaron, motivos de baja) y finanzas (ingresos, gastos y neto por mes, por categoría y comparación mensual). | Dueño y recepción |
| `/admin/promociones` | Catálogo de **promociones**: porcentaje, importe fijo o «lleva X, paga Y»; vigencia; planes; a quién aplica (todos, recomendados, quienes trajeron a alguien, familias, alumnos puntuales); sólo primera cuota o una vez por alumno. Muestra cuántas veces se usó cada una y cuánto se descontó. | Dueño y recepción |
| `/admin/correos` | Avisos automáticos (vencimiento e inactividad) con momento configurable, correos de evento, **plantillas editables** con vista previa y prueba, promociones a todos o a un grupo, **carnet QR a todos** (sólo a quienes todavía no lo recibieron), y registro de cada envío. | Dueño y recepción |
| `/admin/gastos` | Gastos por mes con categorías, comprobante adjunto, estado pagado/pendiente, **gastos recurrentes** que se generan solos cada mes, vencimientos próximos y **resultado neto** (ingresos − gastos). | Dueño y recepción |
| `/admin/planes` | Planes: pase libre, una modalidad o varias; disciplinas incluidas; duración mensual / semestral / anual / personalizada; familiares (varias personas); período de venta y condiciones. | Dueño y recepción |
| `/admin/exportar/[tipo]` | Descarga en Excel: `socios`, `pagos?from=&to=`, `gastos?mes=AAAA-MM`, `asistencias?from=&to=`. | Dueño y recepción |
| `/admin/equipo` | Usuarios del panel y datos públicos del gimnasio. | Dueño |

---

## Reglas de negocio implementadas

- **Alumnos.** Foto desde un archivo o con la webcam de la PC («Sacar foto con
  la cámara»; se achica en el navegador y se guarda en la base), cómo
  conoció la academia (alumno o profesor que lo recomendó, publicidad, redes,
  otros) y, si es menor de 18, datos obligatorios del tutor.
- **Vencimientos.** Los planes mensuales, semestrales y anuales vencen el mismo
  día del mes (el 31/01 + 1 mes = 28/02); los personalizados, por días. El precio
  se copia en cada cuota: cambiar el precio de un plan no toca lo ya vendido.
- **Plan familiar.** Se cobra al titular; cada integrante recibe su cuota con la
  misma vigencia (precio 0) y un `groupId` común.
- **Kiosco.** Semáforo: verde = al día, amarillo = vence en 7 días o menos
  (`EXPIRING_SOON_DAYS`), rojo = vencida (con los días de atraso) o con deuda. Muestra fecha
  exacta y días restantes, y vuelve a escanear solo a los 8 segundos. Si el
  alumno tiene un saldo pendiente figura «Vencido» y muestra cuánto debe.

- **Deuda.** Cada cuota lleva saldo: precio menos los pagos asociados. Se puede
  cobrar menos que el total (o nada) al renovar, y registrar pagos a cuenta
  contra una cuota. Las cuotas cargadas antes de esta función o importadas no
  llevan saldo (`trackBalance = false`), porque no se sabe si se cobraron.
  Lo que no es una cuota (matrícula, indumentaria, examen) se carga como
  **cargo** desde la ficha («Cargar deuda»): suma al saldo hasta que los pagos
  asociados lo cubren, se puede pagar en partes, por link de Mercado Pago, y el
  dueño o administración lo pueden anular.
- **Modificar una cuota** (dueño y recepción, desde la ficha). Cambiar el plan
  conserva el vencimiento; se elige si mantiene el precio o toma el del plan
  nuevo. El descuento (trajo 1 amigo = 50 %, 2 amigos = gratis, otro porcentaje
  o importe) va sobre cualquier deuda, cuota o cargo (también al cobrarla, en
  «Registrar pago»), o en la próxima cuota al renovar si la actual ya está paga. **Cancelar deuda** deja de reclamarla sin registrar un pago: no suma a
  la caja y queda anotado el motivo, la fecha y quién.
- **Seguro ECCO** (`src/lib/insurance.ts`, `/admin/seguros`). Dura 6 meses y es
  independiente de las cuotas: no toca el plan, la deuda ni el estado del alumno.
  Cada renovación es una fila de `Insurance`; si se cobra en el momento crea un
  pago «Seguro ECCO», y si ya venía pago no suma a la caja. La renovación arranca
  cuando vence el actual, o ese día si ya venció.
- **Detalle de cobros.** Informes → Ventas e ingresos lista cada pago del período,
  con búsqueda y filtros por concepto y medio.
- **Gastos.** Las categorías se renombran, se ocultan (dejan de ofrecerse al
  cargar gastos) o se borran si nunca se usaron. El Resumen avisa al dueño y a
  administración de los gastos pendientes que vencen en los próximos 7 días.
- **Correos.** Salen por Gmail (`GMAIL_USER` + `GMAIL_APP_PASSWORD`), otro SMTP o Resend, el primero que esté configurado. Sin ninguno funcionan en **modo prueba**:
  se registran en `/admin/correos` pero no salen. Cada aviso automático tiene una
  clave única (no sale dos veces) y, si un día no corrió, al siguiente se pone al
  día sin mandar textos fuera de fecha. En planes familiares avisa al titular. Si
  el alumno no tiene email se usa el del tutor. Las promociones respetan la baja;
  los avisos de cuota siempre llegan.
- **Envíos en tandas.** El carnet QR a todos y las promociones quedan en marcha y
  salen solos: la primera tanda al confirmar y el resto cada hora, de 10 a 20 h
  (`/api/cron/tandas`). Por Gmail o SMTP, hasta 20 por hora. Se ve el avance y se
  puede cancelar. En cada tanda se recalcula a quién le falta: el que se dio de
  baja, o ya usó su QR, no lo recibe. El plan gratuito de Vercel sólo admite
  crons diarios, por eso `vercel.json` tiene uno por hora y no uno solo.
- **Links de pago (Mercado Pago).** El link renueva el mismo plan a precio de
  lista actual (o salda la deuda de una cuota) y vence a los 10 días. El pago se
  confirma consultando la API de Mercado Pago, nunca por lo que llega en la
  notificación, y es idempotente: la misma operación no registra dos pagos. Si
  no se puede aplicar (p. ej. el plan se dio de baja), el pago se registra igual
  como pago suelto con una nota. Sin `MP_ACCESS_TOKEN` y fuera de producción, la
  página de pago ofrece "simular pago aprobado" para probar el circuito.
- **Profesores.** Una clase «dada» es un turno ya pasado y no cancelado, con
  el profesor asignado a ese turno; para una suplencia se cambia el profesor
  del turno en Turnos y la clase pasa a contar para quien la dio. Presentes =
  el mayor entre las asistencias del turno y las reservas marcadas «presente».
  Hay una liquidación por profesor y mes (no se puede pagar dos veces); se
  puede ajustar el importe y anular el pago, que borra su gasto.
- **Alumnos por modalidad** (en Disciplinas): alumnos con cuota vigente según
  la disciplina de su plan (pase libre aparte) y asistencias de los últimos 30
  días por la disciplina de la clase.
- **Importes.** Los campos de dinero aceptan «15.000» o «15.000,50».
- **Promociones.** Al renovar o dar de alta, el formulario muestra las que
  aplican a ese alumno y plan (y por qué no aplican las demás). El servidor las
  vuelve a evaluar al guardar, así que no se puede forzar una que no
  corresponde. La promoción reemplaza al descuento manual (no se suman) y queda
  registrada en la cuota. «Trajo a alguien» da un uso por cada referido que ya
  tiene una cuota, y la base impide usar dos veces el mismo referido. «Lleva X,
  paga Y» es para planes familiares: un grupo de X o más paga Y/X del precio.
- **Bajas.** «Dar de baja» pide motivo y fecha; al reactivar se cierra. Así los
  informes cuentan bajas por mes y por motivo, y los activos de cada mes
  excluyen a quien estaba de baja.
- **Informes.** Los días se cortan en hora argentina (UTC−3), no en la del
  servidor. «No renovaron» = una cuota venció y no empezó otra en los 30 días
  siguientes (`RENEWAL_GRACE_DAYS`); las que vencieron hace menos figuran «en
  plazo». Los gastos cuentan por su fecha, pagados o pendientes, igual que en
  Gastos.
- **Estado del socio.** No se guarda en la base: se calcula siempre a partir de la
  última membresía (`src/lib/membership.ts`). `ACTIVE`, `EXPIRING` (vence dentro de
  7 días, configurable en `EXPIRING_SOON_DAYS`), `INACTIVE` (vencida,
  o con cualquier deuda aunque la cuota siga en fecha) y `SUSPENDED` (baja manual).
  La deuda sólo cambia cómo figura: no bloquea el ingreso ni las reservas.
  Los días de atraso cuentan desde que venció la cuota o desde que debe, lo más
  viejo (`overdueDays`; en un cargo, `dueSince` o su fecha). Así nunca queda desactualizado.
- **Renovación encadenada.** Si la cuota vigente todavía no venció, la nueva empieza
  al día siguiente del vencimiento: no se regalan ni se cobran días de más.
- **Reservas.** Se controla cupo, clase cancelada, turno ya iniciado y reserva
  duplicada. Desde el sitio público sólo reservan socios con la cuota al día;
  recepción puede anotar igual a un socio vencido (queda avisado).
- **Check-in.** Un DNI vencido no registra asistencia y muestra el aviso de renovar.
  Si el socio tenía reserva en una clase que empieza dentro de ±45 minutos, esa
  reserva queda marcada como *presente*. Dos marcas dentro de la misma hora no
  duplican el registro.
- **Clases de prueba.** El correo de confirmación sale al agendar (si el interesado
  tiene email); el de seguimiento lo manda el envío diario a quienes vinieron hace N
  días (2 por defecto, configurable en Correos) y todavía no se inscribieron, una sola
  vez por interesado. Al inscribir desde la ficha, el alumno queda vinculado.
- **Ventas.** El stock se descuenta con una condición (stock ≥ cantidad) dentro de una
  transacción: dos ventas simultáneas nunca lo dejan negativo. Cada venta genera un
  pago con concepto «Venta: …» (sin alumno si es de mostrador) o un cargo pendiente si
  queda a cuenta; en Informes aparece como «Ventas de productos».
- **Roles.** `OWNER` ve todo (incluida la caja y el equipo), `ADMIN` gestiona el día
  a día, `TRAINER` accede a socios, turnos y asistencias. Las rutas se protegen en
  `src/app/admin/layout.tsx` y cada server action revalida el rol.
- **Límite de intentos.** El kiosco, la reserva online y el login frenan los intentos
  repetidos desde una misma IP (`src/lib/rate-limit.ts`). Sin esto, cualquiera puede
  probar documentos uno tras otro y averiguar quién es socio y si está al día. Sólo
  se cuentan los fallidos y un acierto borra el contador, así el uso normal de un
  kiosco compartido nunca queda bloqueado.

---

## Arquitectura

```
src/
  app/
    (site)/          landing y grilla pública (layout con header y footer)
    checkin/         kiosco de asistencia (pantalla completa)
    login/
    admin/           panel, protegido por rol
  components/        UI compartida y formularios de cliente
  lib/
    actions/         server actions (mutaciones) por dominio
    queries.ts       lecturas del panel y del sitio
    auth.ts          sesión JWT en cookie httpOnly + roles
    gym.ts           resuelve el gimnasio activo del request
    membership.ts    estados de cuota y mensajes del kiosco
prisma/
  schema.prisma      modelo de datos
  seed.ts            datos iniciales
```

**Multi-tenant preparado.** Todas las tablas de negocio cuelgan de `Gym` mediante
`gymId`, y las claves naturales son compuestas (`gymId + dni`, `gymId + email`,
`gymId + nombre de clase`). Hoy corre para un solo gimnasio: el tenant se resuelve en
`src/lib/gym.ts`. Para vender la plataforma a varios gimnasios sólo hay que cambiar
esa función (por subdominio, por path o por el `gymId` de la sesión) y agregar el
registro de gimnasios — sin migrar datos ni tocar el resto del código.

Las mutaciones son **server actions** (`src/lib/actions/`), no endpoints REST: cada
una valida sesión y rol, escribe con Prisma y revalida las rutas afectadas.

---

## Operación

### Migraciones

El esquema se versiona con migraciones de Prisma (`prisma/migrations/`). Al cambiar
`schema.prisma`:

```bash
npm run db:migrate
```

crea la migración y la aplica en desarrollo. En producción:

```bash
npm run db:deploy
```

Nunca uses `prisma db push` contra una base con datos reales: aplica los cambios
sin registrarlos y puede borrar columnas sin avisar.

### Respaldos

```bash
npm run backup
```

El dueño también lo descarga desde el panel, en **Equipo → Descargar respaldo**
(`/admin/respaldo`), sin necesidad de tener el proyecto.

Guarda **todas las tablas** en `backups/gymcore-AAAA-MM-DD-HHMM.json` (alumnos, cuotas,
pagos, cargos, gastos, ventas, inventario, interesados, fotos y comprobantes incluidos);
una tabla nueva entra sola. Los hashes de contraseña quedan afuera a
propósito. Es **complemento**, no reemplazo, del point-in-time recovery del
proveedor: para producción, el plan pago de Neon (o equivalente) con PITR es
obligatorio, y conviene correr este script una vez por día desde una tarea
programada.

### Contraseñas

- El dueño cambia la contraseña de cualquier miembro del equipo desde
  **Panel → Equipo**.
- Si el dueño se queda afuera, quien administre el servidor la reinicia con:

```bash
npm run reset-password -- dueno@ironhouse.com
```

Sin el segundo argumento genera una contraseña al azar, legible por teléfono, y la
imprime. Sin argumentos, lista los usuarios cargados.

> El flujo de "olvidé mi contraseña" por email no está implementado: requiere elegir
> un proveedor de correo (Resend, SES) y verificar un dominio. Con eso definido son
> unas pocas horas de trabajo.

---

## Despliegue

1. Subí el repo a GitHub.
2. Importalo en [Vercel](https://vercel.com) y cargá `DATABASE_URL`, `DIRECT_URL` y
   `AUTH_SECRET` como variables de entorno.
3. Para correos y cobros online, cargá también `CRON_SECRET`, el envío de
   correos (`GMAIL_USER` + `GMAIL_APP_PASSWORD` con una cuenta de Gmail, sin
   dominio; o `RESEND_API_KEY` + `EMAIL_FROM` con dominio propio), y
   `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` (ver `.env.example`). `vercel.json` programa los avisos todos los días a las 9 h
   (12 UTC). En Mercado Pago, configurá el webhook de pagos apuntando a
   `https://tu-dominio/api/mercadopago/webhook`.
4. El `build` corre `prisma generate`. Para aplicar el esquema la primera vez y en
   cada actualización, ejecutá `npm run db:deploy` apuntando a la base de producción.

Para el kiosco de recepción: abrí `/checkin` en la tablet o PC de entrada, en modo
pantalla completa. Es la única pantalla del sistema que no pide login.

### En el celular

El panel funciona desde el teléfono sin instalar nada: se abre la misma URL en el
navegador y conviene agregarla a la pantalla de inicio. Abajo aparece una barra de
pestañas con Resumen, Socios, Turnos y Asistencias, y el botón **Más** abre el
resto (Clases, Pagos, Planes, Equipo y el kiosco). Las tablas del panel —socios,
pagos, asistencias, cuotas— se muestran como lista de tarjetas en pantallas
chicas, así no hay que arrastrar de costado para leer una fila. De 768 px para
arriba vuelven las tablas completas.

### Antes del primer gimnasio real

- [x] Importador de socios desde Excel/CSV
- [x] Límite de intentos en kiosco, reservas y login
- [x] Reseteo de contraseña sin depender del correo
- [x] Migraciones versionadas y script de respaldo
- [ ] Plan pago de base de datos con point-in-time recovery
- [ ] Respaldo diario automático (tarea programada corriendo `npm run backup`)
- [ ] Página de términos y política de privacidad (se guardan DNI, teléfono y
      observaciones médicas: aplica la Ley 25.326)
- [x] Panel usable desde el celular (barra de pestañas y listas en vez de tablas)

---

## Roadmap (fases siguientes)

Ver [`docs/ROADMAP.md`](docs/ROADMAP.md) para el detalle de rutinas, entrenadores,
rutinas con IA, nutrición, recovery, portal del socio y cobros online.
