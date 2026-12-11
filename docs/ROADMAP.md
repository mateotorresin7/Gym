# Roadmap

La fase 1 (MVP núcleo) está implementada: landing, socios, membresías, turnos,
asistencia por DNI, cobros manuales y panel con roles.

Lo que sigue, en el orden que conviene construirlo.

---

## Fase 2 — Rutinas y entrenadores

**Modelo a agregar** (`prisma/schema.prisma`):

```prisma
model Exercise {        // biblioteca del gimnasio
  id, gymId, name, muscleGroup, equipment, videoUrl, instructions
}

model Routine {
  id, gymId, memberId, trainerId, name, goal, level,
  status: DRAFT | PUBLISHED | ARCHIVED,
  startDate, endDate, notes
  days: RoutineDay[]
}

model RoutineDay {      // día 1 "Empuje", día 2 "Tirón", ...
  id, routineId, order, title, notes
  items: RoutineItem[]
}

model RoutineItem {
  id, dayId, exerciseId, order, sets, reps, restSec, tempo, weightHint, notes
}

model RoutineLog {      // lo que el socio efectivamente hizo
  id, memberId, routineItemId, date, sets, reps, weight, rpe
}
```

**Pantallas**

- `/admin/rutinas` — listado por entrenador y por socio, estado de cada rutina.
- `/admin/rutinas/[id]` — editor de rutina: días, ejercicios, series y notas.
- Bloque "Rutina activa" en la ficha del socio, con botón para asignar o duplicar.
- Biblioteca de ejercicios con video, reutilizable entre rutinas.

**Permisos**: `TRAINER` edita sólo las rutinas de sus socios; `OWNER`/`ADMIN`, todas.

---

## Fase 3 — Portal del socio

Hoy el socio opera con su DNI (reserva y check-in) sin contraseña. El portal agrega
cuenta propia:

- Login de socio (el modelo ya tiene `Member.userId` y el rol `MEMBER`).
- `/mi` — cuota y vencimiento, próximas reservas, historial de asistencias.
- `/mi/rutina` — rutina asignada, con registro de cargas por serie (`RoutineLog`).
- Reserva y cancelación de turnos desde la cuenta.
- Login por DNI + código de WhatsApp como alternativa a la contraseña.

---

## Fase 4 — Rutinas con IA

Generación y adaptación de rutinas con Claude, **siempre supervisadas** por un
entrenador antes de publicarse.

**Flujo**

1. El entrenador abre "Generar rutina" sobre la ficha del socio.
2. Se arma el prompt con: objetivo, nivel, disponibilidad semanal, lesiones y
   observaciones médicas (`Member.medicalNotes`), equipamiento del gimnasio
   (biblioteca de ejercicios) e historial de cargas (`RoutineLog`).
3. Claude devuelve la rutina en JSON validado con Zod contra la biblioteca de
   ejercicios: **no puede inventar ejercicios** que el gimnasio no tenga.
4. La rutina se guarda como `DRAFT`. El socio no la ve hasta que el entrenador la
   revisa, ajusta y la pasa a `PUBLISHED`. Queda registrado quién la aprobó.
5. "Adaptar": con las cargas registradas y el feedback del socio, se propone la
   progresión de la semana siguiente — también como borrador.

**Implementación**: `@anthropic-ai/sdk` en una server action, `ANTHROPIC_API_KEY` en
el entorno, salida estructurada con tool use, y un registro de cada generación
(prompt, respuesta, costo) para auditar. Modelo sugerido: `claude-sonnet-5`.

**Encuadre**: la IA propone, el profesional decide. Nunca se publica una rutina sin
aprobación humana, y las observaciones médicas son insumo para el entrenador, no
para dar indicaciones clínicas.

---

## Fase 5 — Nutrición y recovery

- **Nutrición**: `NutritionPlan` por socio (objetivo, calorías, macros, comidas),
  cargado por nutricionista (nuevo rol `NUTRITIONIST`) y visible en el portal.
- **Recovery**: los servicios con turno propio (sauna, masajes, crioterapia, cabina)
  se modelan como `GymClass` con `capacity: 1` y sala propia, o como un `Service`
  aparte si necesitan precio por sesión y paquetes de sesiones.

---

## Fase 6 — Cobros online y comunicaciones

- **Mercado Pago**: link de pago por cuota y suscripción con débito automático,
  webhook que crea el `Payment` y extiende la `Membership`.
- **Recordatorios**: aviso automático por WhatsApp/email 3 días antes del
  vencimiento y a los socios vencidos hace más de 7 días.
- **Reportes**: retención mes a mes, ocupación por clase y horario, ranking de
  asistencia, ingresos proyectados.

---

## Fase 7 — SaaS multi-gimnasio

El modelo de datos ya está particionado por `gymId`. Falta:

- Registro de gimnasios y onboarding autoguiado.
- Resolución del tenant por subdominio (`gimnasio.gymcore.app`) en
  `src/lib/gym.ts` + middleware.
- Planes de suscripción de la plataforma y facturación.
- Personalización por gimnasio: logo, colores, dominio propio.
