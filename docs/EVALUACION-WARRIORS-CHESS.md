# Warriors Chess — Evaluación de requisitos sobre GymCore

Fecha: 10/12/2026

Leyenda: ✅ **Ya existe** · 🔧 **Adaptar** (hay base, hay que ampliarla) · 🆕 **Desde cero**

Los tiempos son **días hábiles de desarrollo** de una persona, con pruebas incluidas.
No incluyen esperas de terceros (alta en Mercado Pago, verificación del dominio de
correo, certificado de ARCA).

---

## Resumen

| Módulo | Estado | Días |
| --- | --- | --- |
| A. Gestión de miembros | 🔧 mayormente hecho | 3–4 |
| B. Membresías y planes | 🔧 base sólida | 4–5 |
| C. Pagos, vencimientos y cobranzas | 🔧 parcial | 5–7 |
| D. Asistencia por DNI / QR | ✅ casi completo | 1–2 |
| E. Informes y estadísticas | 🔧 parcial | 5–7 |
| F. Descuentos y promociones | 🔧 sólo descuento manual | 4–5 |
| G. Correos automáticos | 🆕 | 6–8 |
| H. Gestión de gastos | 🆕 | 4–5 |
| **Total etapa 1 (prioritarias)** | | **32–43 días ≈ 7 a 9 semanas** |

Todo es viable. Nada de la lista obliga a rehacer el sistema: la base de datos ya
está pensada para crecer (migraciones versionadas, roles y estructura preparada
para varias sedes).

---

## 1. Funcionalidades prioritarias

### A. Gestión de miembros — 🔧 3–4 días

**Ya existe**
- Listado de socios con buscador (nombre, DNI, email, teléfono) y filtros por estado.
- Alta y edición con nombre, apellido, email, teléfono, DNI, fecha de nacimiento,
  dirección, contacto de emergencia, observaciones médicas y observaciones generales.
- Importación masiva desde Excel/CSV para cargar la base actual de una vez.
- Ficha completa del alumno con cuotas, pagos, asistencias y graduaciones.

**A adaptar**
- **Fotografía**: el campo ya está en la base; falta la subida del archivo (requiere
  un almacenamiento de imágenes, p. ej. Vercel Blob). También se puede sacar la foto
  con la cámara de la PC de recepción.
- **Cómo llegó a la academia**: nuevo campo con las 5 opciones. Si es
  "recomendación de un miembro" o "de un profesor/personal", aparece un buscador
  para elegir quién lo recomendó. Esto alimenta los informes (E) y el descuento por
  referido (F).
- **Tutor para menores**: si la fecha de nacimiento indica menos de 18 años, se
  habilita la sección del tutor (nombre, DNI, teléfono, email, parentesco).

### B. Membresías y planes — 🔧 4–5 días

**Ya existe**
- Planes configurables con nombre, descripción, precio, duración y cupo semanal.
- Dos tipos: **Pase libre** (todas las disciplinas) y **Una modalidad** (se elige la
  disciplina al inscribir).
- **Vencimiento automático** según la duración, con renovación encadenada: si el
  alumno renueva antes de vencer, la nueva cuota arranca al día siguiente del
  vencimiento (no pierde ni regala días).
- **Histórico protegido**: el precio se guarda en cada membresía contratada, así que
  cambiar el precio de un plan no altera lo que ya pagó nadie.
- Descuento manual por membresía, con motivo.

**A adaptar**
- **Duración en meses calendario** (mensual, semestral, anual) además de días
  personalizados. Hoy se mide en días, lo que en meses de 31 o 28 días corre la fecha.
- **Planes con varias disciplinas elegidas** (p. ej. "2 modalidades").
- **Membresías familiares**: un grupo de alumnos ligado a una misma membresía o pago.
- **Vigencia del plan** (fecha desde/hasta en que se ofrece) para promocionales y
  especiales, y campo de **condiciones particulares**.

### C. Pagos, vencimientos y cobranzas — 🔧 5–7 días

**Ya existe**
- Registro de pagos por alumno: fecha, monto, medio de pago, membresía asociada.
- Historial completo de cuotas y pagos en la ficha del alumno.
- Caja con totales por medio de pago y filtro por fechas.
- Panel con listas de cuotas **por vencer** y **vencidas**.

**A desarrollar**
- **Deuda / saldo pendiente explícito**: hoy el sistema sabe si alguien está
  vencido, pero no lleva un saldo ("debe $X"). Se agregan cargos pendientes y pagos
  parciales.
- **Aviso de renovación por email** al acercarse o llegar el vencimiento (se apoya
  en el módulo G).
- **Links de pago con Mercado Pago**: el aviso incluye un link; cuando el alumno
  paga, Mercado Pago avisa al sistema, que registra el pago y renueva la membresía
  solo. El mismo link se puede mandar por WhatsApp con un botón desde la ficha.
  (3–4 de los días de este módulo.)

> **Aviso de pago y factura son cosas distintas**, como se pide. El aviso es interno
> del sistema; la factura electrónica de ARCA es un módulo aparte (ver sección 4).

### D. Control de asistencia por DNI o QR — ✅ 1–2 días

**Ya existe**
- **Pantalla de recepción** (`/checkin`) sin login ni app: teclado numérico para el
  DNI **y** lectura de QR con la cámara de la tablet/PC.
- Cada alumno tiene un **QR personal permanente**, que no contiene datos personales.
- Identifica al alumno y muestra nombre, foto, plan y estado.
- Registra cada ingreso con fecha, hora, método (DNI/QR) y disciplina; evita
  registros duplicados y bloquea intentos repetidos de adivinar DNIs.
- Configurable si un alumno vencido puede entrar igual (queda avisado) o no.
- Listado de asistencias por día en el panel.

**A ajustar**
- Mostrar siempre la **fecha exacta de vencimiento** y los **días que faltan / días
  de atraso**.
- **Semáforo de colores** con las reglas de Warriors Chess: verde, amarillo y rojo
  (ver pregunta 1 al final).
- **Envío del QR por email** al registrarse (depende del módulo G).

### E. Informes y estadísticas — 🔧 5–7 días

**Ya existe**: ingresos del mes, caja filtrable por fechas, gráfico de asistencias y
contadores de activos / por vencer / vencidos.

**A desarrollar** (sección "Informes" nueva)
- **Ventas e ingresos**: hoy, semana, mes, mes a la fecha, período personalizado y
  **comparación entre dos períodos**.
- **Altas por mes**, con selector de año.
- **Fuentes de captación**: cuántos alumnos trajo cada canal (requiere el campo de A).
- **Bajas y evolución de activos**: registrar la baja con fecha y motivo, y graficar
  la cantidad de activos mes a mes.
- **Finanzas**: ingresos, gastos, gastos por categoría, comparación mensual y
  **resultado neto** (requiere H).

### F. Descuentos y promociones — 🔧 4–5 días

**Ya existe**: descuento manual (importe y motivo) al cargar una membresía.

**A desarrollar**: catálogo de promociones reutilizables, cada una con
- tipo: porcentaje o importe fijo;
- vigencia (desde / hasta);
- a qué planes aplica y a quién (todos, referidos, familias, alumnos puntuales);
- reglas especiales: **50 % por referido** (usa el dato de "cómo llegó") y
  **3x2 familiar** (usa las membresías familiares de B).

El sistema sugiere las promociones que aplican al cobrar y deja registro de cuál se usó.

### G. Correos electrónicos automáticos — 🆕 6–8 días

Hoy el sistema no envía correos. Se construye:
- Integración con un proveedor de correo (Resend o similar) y el dominio de la academia,
  para que los mails lleguen desde `@warriorschess…` y no a spam.
- **Plantillas editables desde el panel**, con datos automáticos (nombre, fecha de
  vencimiento, monto, link de pago, QR).
- **Reglas con tiempos configurables**: 7 días antes, 3 días antes, el día del
  vencimiento, ya vencido, **7 días sin asistir**.
- Correos de evento: bienvenida, confirmación de inscripción, confirmación de pago,
  envío del QR.
- Promociones y novedades a todos o a un grupo, con opción de darse de baja (los de
  cuotas siempre llegan).
- Registro de cada envío, para no mandar el mismo aviso dos veces y poder ver qué se
  le mandó a cada alumno.

### H. Gestión de gastos — 🆕 4–5 días

- Carga de gastos con descripción, categoría, importe, fecha, vencimiento, medio de
  pago, estado (pagado / pendiente), comprobante adjunto y observaciones.
- Las 9 categorías actuales vienen cargadas y se pueden editar.
- **Gastos recurrentes** (alquiler, expensas, internet, seguros): se generan solos
  cada mes como "pendiente" para confirmar el importe y marcarlos pagados.
- Aviso de gastos próximos a vencer en el panel.
- Conectado a los informes financieros de E (resultado neto).

---

## 2. Funcionalidades importantes (segunda etapa)

| Módulo | Estado | Días | Comentario |
| --- | --- | --- | --- |
| A. Profesores | 🔧 | 2–3 (+2–3 pagos) | Ya existen usuarios con rol Entrenador asignables a clases y turnos. Falta ficha con disciplinas y horarios, registro de clases dadas y liquidación de pagos. |
| B. Disciplinas y horarios | ✅ | 1 | Ya existe: alta de disciplinas, clases, grilla semanal con profesor asignado, y además **graduaciones/cinturones** por disciplina. Falta el conteo de alumnos por modalidad. |
| C. Clases de prueba y potenciales alumnos | 🆕 | 3–4 | Registro, seguimiento por email (reusa G) y **conversión a miembro con un clic**, sin recargar datos. |
| D. Inventario y ventas | 🆕 | 5–7 | Productos con costo, precio, stock, talles y variantes; la venta descuenta stock y suma a la caja y a los informes. |
| **Total etapa 2** | | **≈ 3 a 4 semanas** | |

---

## 3. Funcionalidades para una etapa futura

| Funcionalidad | Estado | Comentario |
| --- | --- | --- |
| Reservas de clases | ✅ **Ya existe** | Grilla pública con cupos en vivo; el alumno reserva con su DNI. Recepción también puede anotar alumnos. |
| Permisos diferenciados | ✅ **Ya existe** | Dueño, Recepción y Entrenador, cada uno con su acceso. Se pueden afinar. |
| Portal de alumnos | 🔧 | La base ya lo contempla. ~1–2 semanas. |
| Exportación Excel / PDF | 🔧 | La librería de Excel ya está en el sistema (se usa para importar). 2–3 días; conviene adelantarlo a la etapa 1. |
| Rentabilidad por disciplina | 🔧 | Viable: las asistencias ya guardan la disciplina, lo que permite repartir los ingresos de Pase Libre según uso real. |
| Retención y abandono avanzados | 🔧 | Se construye sobre los informes de E. |
| Documentos y autorizaciones de menores | 🆕 | Subida y vencimiento de documentos por alumno. |
| Firma de reglamentos | 🆕 | Firma simple en pantalla (trazo + fecha + registro) es viable y rápida. Firma digital con validez legal plena requiere un proveedor externo. |

---

## 4. Consideraciones generales

| Pedido | Estado |
| --- | --- |
| 1. Sistema web, también en celular | ✅ Funciona en el navegador del celular, con menú y listas adaptadas. |
| 2. Panel sencillo e intuitivo | ✅ |
| 3. Exportar información | 🔧 Ver punto anterior. |
| 4. Copias de seguridad | 🔧 Existe el respaldo completo; falta programarlo diario y contratar una base con recuperación a cualquier momento. |
| 5. Niveles de acceso | ✅ |
| 6. Correos configurables | 🆕 Módulo G. |
| 7. Medios de pago de Argentina | 🔧 Efectivo, transferencia, tarjeta y Mercado Pago ya se registran; falta el cobro online (C). |
| 8. Crecer sin rehacer | ✅ Estructura modular y migraciones versionadas. |
| Facturación ARCA | 🆕 Módulo separado de los avisos de pago: factura electrónica (A/B/C según condición fiscal) a partir de un pago. 5–8 días. Requiere CUIT, punto de venta habilitado para web service y certificado digital, que gestiona el contador. |

---

## 5. Propuesta de etapas

**Etapa 1A — Operación diaria (semanas 1–3)**
A Miembros · B Membresías · D Asistencia con semáforo · H Gastos · exportación a Excel.
Al terminar se puede empezar a usar en recepción con la base real importada.

**Etapa 1B — Cobranza automática (semanas 4–6)**
G Correos automáticos · C Deuda, avisos y links de Mercado Pago · envío del QR.

**Etapa 1C — Información para decidir (semanas 7–9)**
E Informes y estadísticas · F Descuentos y promociones.

**Etapa 2 (≈ 3–4 semanas)**: clases de prueba, profesores, inventario y ventas.

**Etapa 3**: portal de alumnos, documentos y firma, ARCA (o antes, si es urgente),
estadísticas avanzadas.

Cada etapa se entrega funcionando y en uso; la siguiente se ajusta con lo que se
aprende de la anterior.

---

## 6. Puntos a definir con Warriors Chess

1. **Semáforo**: verde con 14 días o más y amarillo con 7 o menos deja sin color el
   rango de **8 a 13 días**. Propuesta: verde con 8 o más, amarillo con 7 o menos.
   ¿O amarillo desde 13?
2. **Alumno vencido en el kiosco**: ¿puede entrar igual (queda avisado en rojo) o se
   le niega el ingreso hasta que pase por recepción?
3. **Membresía familiar**: ¿un único pago para todo el grupo, o cada integrante paga
   con descuento?
4. **Deuda**: al vencer, ¿se genera automáticamente una deuda por la cuota siguiente,
   o el alumno sólo figura "vencido" hasta que renueva?
5. **WhatsApp**: el link listo para enviar desde la ficha no tiene costo. El envío
   automático por WhatsApp requiere la API oficial de WhatsApp Business (costo por
   mensaje y aprobación de Meta). ¿Alcanza con el primero para empezar?
6. **Dominio y correo**: ¿la academia tiene dominio propio para enviar los mails?
7. **ARCA**: ¿qué condición fiscal tiene la academia y hace falta facturar desde el
   primer día?

## 7. Servicios externos necesarios

| Servicio | Para qué | Costo aproximado |
| --- | --- | --- |
| Hosting (Vercel) | El sistema | Gratis al inicio; plan pago al crecer |
| Base de datos (Neon/Supabase) | Datos y respaldos | Plan pago recomendado para producción |
| Envío de emails (Resend) | Módulo G | Gratis hasta 3.000 mails/mes |
| Almacenamiento de archivos | Fotos y comprobantes | Bajo |
| Mercado Pago | Cobros online | Comisión por cobro |
| Certificado ARCA | Facturación | Sin costo, lo gestiona el contador |
