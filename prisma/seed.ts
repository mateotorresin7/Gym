/**
 * Datos iniciales de Warriors Chess: academia, equipo, disciplinas, planes,
 * clases, turnos, alumnos, graduaciones y asistencias de ejemplo.
 * Se puede correr varias veces; usa upsert sobre claves naturales.
 */
import { PrismaClient, type PaymentMethod, type PlanKind } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const GYM_NAME = process.env.SEED_GYM_NAME ?? "Warriors Chess";
const OWNER_EMAIL = process.env.SEED_OWNER_EMAIL ?? "dueno@warriorschess.com";
const OWNER_PASSWORD = process.env.SEED_OWNER_PASSWORD ?? "admin1234";

const slug = GYM_NAME.normalize("NFD")
  .replace(/[̀-ͯ]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

const at = (d: Date, hh: number, mm = 0) => {
  const r = new Date(d);
  r.setHours(hh, mm, 0, 0);
  return r;
};

const pick = <T,>(arr: T[], i: number) => arr[i % arr.length];

async function main() {
  const hash = await bcrypt.hash(OWNER_PASSWORD, 10);

  const gym = await prisma.gym.upsert({
    where: { slug },
    update: {},
    create: {
      name: GYM_NAME,
      slug,
      tagline: "Disciplina. Fuerza. Comunidad.",
      address: "Av. Siempre Viva 1234, Buenos Aires",
      phone: "+54 11 5555-1234",
      email: "hola@warriorschess.com",
      instagram: "warriorschess",
      whatsapp: "5491155551234",
      heroUrl:
        "https://images.unsplash.com/photo-1549719386-74dfcbf7dbed?auto=format&fit=crop&w=2000&q=80",
      allowOverdueCheckIn: false,
    },
  });

  // ------------------------------------------------------------- Equipo
  const staff = [
    { email: OWNER_EMAIL, name: "Martín Álvarez", role: "OWNER" as const, bio: "Dueño y head coach." },
    { email: "recepcion@warriorschess.com", name: "Carla Gómez", role: "ADMIN" as const, bio: "Recepción y atención al alumno." },
    { email: "boxeo@warriorschess.com", name: "Diego Ramírez", role: "TRAINER" as const, bio: "Profesor de Boxeo." },
    { email: "jiujitsu@warriorschess.com", name: "Lucía Fernández", role: "TRAINER" as const, bio: "Profesora de Jiu-Jitsu." },
    { email: "mma@warriorschess.com", name: "Bruno Acosta", role: "TRAINER" as const, bio: "Profesor de MMA." },
    { email: "muaythai@warriorschess.com", name: "Sofía Pérez", role: "TRAINER" as const, bio: "Profesora de Muay Thai." },
  ];

  const users = [];
  for (const s of staff) {
    users.push(
      await prisma.user.upsert({
        where: { gymId_email: { gymId: gym.id, email: s.email } },
        update: { name: s.name, role: s.role, bio: s.bio },
        create: { ...s, gymId: gym.id, passwordHash: hash },
      }),
    );
  }
  const reception = users[1];
  const trainerByDiscipline: Record<string, (typeof users)[number]> = {
    Boxeo: users[2],
    "Jiu-Jitsu": users[3],
    MMA: users[4],
    "Muay Thai": users[5],
  };

  // --------------------------------------------------------- Disciplinas
  const disciplineData = [
    { name: "Boxeo", color: "#0ea5e9", sortOrder: 0 },
    { name: "Jiu-Jitsu", color: "#10b981", sortOrder: 1 },
    { name: "MMA", color: "#e11d48", sortOrder: 2 },
    { name: "Muay Thai", color: "#f59e0b", sortOrder: 3 },
  ];

  const disciplines = [];
  for (const d of disciplineData) {
    disciplines.push(
      await prisma.discipline.upsert({
        where: { gymId_name: { gymId: gym.id, name: d.name } },
        update: { color: d.color, sortOrder: d.sortOrder },
        create: { ...d, gymId: gym.id },
      }),
    );
  }
  const disciplineByName = Object.fromEntries(disciplines.map((d) => [d.name, d]));

  // -------------------------------------------------------------- Planes
  const planData: Array<{
    name: string;
    description: string;
    kind: PlanKind;
    price: number;
    durationDays: number;
    featured: boolean;
    sortOrder: number;
  }> = [
    {
      name: "Pase Libre",
      description: "Entrená todas las disciplinas: Boxeo, Jiu-Jitsu, MMA y Muay Thai.",
      kind: "FREE_PASS",
      price: 60000,
      durationDays: 30,
      featured: true,
      sortOrder: 0,
    },
    {
      name: "Plan Individual",
      description: "Acceso a una sola disciplina, a elección al inscribirte.",
      kind: "SINGLE_DISCIPLINE",
      price: 40000,
      durationDays: 30,
      featured: false,
      sortOrder: 1,
    },
  ];

  const plans = [];
  for (const p of planData) {
    plans.push(
      await prisma.plan.upsert({
        where: { gymId_name: { gymId: gym.id, name: p.name } },
        update: p,
        create: { ...p, gymId: gym.id },
      }),
    );
  }
  const freePass = plans.find((p) => p.kind === "FREE_PASS")!;
  const singleDiscipline = plans.find((p) => p.kind === "SINGLE_DISCIPLINE")!;

  // -------------------------------------------------------------- Clases
  const classData = [
    {
      name: "Boxeo — Técnica y guanteo",
      discipline: "Boxeo",
      description: "Técnica, guanteo y trabajo de bolsa con acondicionamiento físico.",
      durationMin: 60, capacity: 16, room: "Ring", level: "Todos los niveles",
      imageUrl: "https://images.unsplash.com/photo-1549719386-74dfcbf7dbed?auto=format&fit=crop&w=1200&q=80",
      times: [{ days: [1, 3, 5], hour: 19 }, { days: [2, 4], hour: 8 }],
    },
    {
      name: "Jiu-Jitsu — Fundamentos",
      discipline: "Jiu-Jitsu",
      description: "Posiciones, pases de guardia y sumisiones desde cero.",
      durationMin: 75, capacity: 18, room: "Tatami 1", level: "Todos los niveles",
      imageUrl: "https://images.unsplash.com/photo-1555597673-b21d5c935865?auto=format&fit=crop&w=1200&q=80",
      times: [{ days: [1, 3], hour: 20 }, { days: [6], hour: 10 }],
    },
    {
      name: "MMA — Combinado",
      discipline: "MMA",
      description: "Striking, grappling y trabajo de jaula combinados.",
      durationMin: 60, capacity: 14, room: "Jaula", level: "Intermedio",
      imageUrl: "https://images.unsplash.com/photo-1517438476312-10d79c0777c2?auto=format&fit=crop&w=1200&q=80",
      times: [{ days: [2, 4], hour: 20 }],
    },
    {
      name: "Muay Thai — Clinch y patadas",
      discipline: "Muay Thai",
      description: "Trabajo de clinch, codos, rodillas y patadas en pera y manoplas.",
      durationMin: 60, capacity: 16, room: "Ring", level: "Todos los niveles",
      imageUrl: "https://images.unsplash.com/photo-1583473848882-f9a5bc7fd2ee?auto=format&fit=crop&w=1200&q=80",
      times: [{ days: [1, 3, 5], hour: 18 }],
    },
  ];

  const classes = [];
  for (const c of classData) {
    const { times, discipline, ...fields } = c;
    const trainerId = trainerByDiscipline[discipline].id;
    const disciplineId = disciplineByName[discipline].id;
    const created = await prisma.gymClass.upsert({
      where: { gymId_name: { gymId: gym.id, name: c.name } },
      update: { ...fields, disciplineId, trainerId },
      create: { ...fields, gymId: gym.id, disciplineId, trainerId },
    });
    classes.push({ ...created, times });
  }

  // -------------------------------------------- Turnos (2 semanas hacia adelante)
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (const c of classes) {
    for (let d = -7; d < 14; d++) {
      const day = addDays(today, d);
      for (const slot of c.times) {
        if (!slot.days.includes(day.getDay())) continue;
        const startsAt = at(day, slot.hour);
        await prisma.classSession.upsert({
          where: { classId_startsAt: { classId: c.id, startsAt } },
          update: {},
          create: {
            gymId: gym.id,
            classId: c.id,
            startsAt,
            endsAt: new Date(startsAt.getTime() + c.durationMin * 60_000),
            capacity: c.capacity,
            trainerId: c.trainerId,
          },
        });
      }
    }
  }

  // ------------------------------------------------------------- Grados
  const rankData: Record<string, string[]> = {
    Boxeo: ["Principiante", "Intermedio", "Avanzado", "Competidor"],
    "Jiu-Jitsu": ["Blanca", "Azul", "Púrpura", "Marrón", "Negra"],
    MMA: ["Principiante", "Amateur", "Avanzado", "Profesional"],
    "Muay Thai": ["Prajioud Blanco", "Prajioud Amarillo", "Prajioud Verde", "Prajioud Azul", "Prajioud Rojo"],
  };

  const ranksByDiscipline: Record<string, { id: string; name: string }[]> = {};
  for (const [disciplineName, names] of Object.entries(rankData)) {
    const disciplineId = disciplineByName[disciplineName].id;
    const ranks = [];
    for (const [i, name] of names.entries()) {
      ranks.push(
        await prisma.disciplineRank.upsert({
          where: { disciplineId_name: { disciplineId, name } },
          update: { sortOrder: i },
          create: { gymId: gym.id, disciplineId, name, sortOrder: i },
        }),
      );
    }
    ranksByDiscipline[disciplineName] = ranks;
  }

  // ------------------------------------------------------------- Alumnos
  const nombres = ["Juan", "María", "Lucas", "Camila", "Nicolás", "Valentina", "Federico", "Agustina", "Tomás", "Julieta", "Matías", "Florencia", "Ramiro", "Micaela", "Ignacio", "Rocío", "Gonzalo", "Brenda", "Emiliano", "Paula", "Santiago", "Antonella", "Joaquín", "Carolina", "Bruno", "Melina", "Franco", "Daniela", "Leandro", "Sabrina", "Agustín", "Milagros"];
  const apellidos = ["Pérez", "González", "Rodríguez", "Fernández", "López", "Martínez", "Sánchez", "Romero", "Sosa", "Torres", "Ruiz", "Flores", "Acosta", "Benítez", "Medina", "Suárez", "Herrera", "Aguirre", "Gutiérrez", "Molina"];
  const methods: PaymentMethod[] = ["CASH", "TRANSFER", "CARD", "MERCADOPAGO"];
  const disciplineNames = disciplines.map((d) => d.name);

  const memberIds: string[] = [];
  const memberDiscipline = new Map<string, string | null>(); // memberId -> disciplineId snapshot (null = Pase Libre)
  const memberPlanName = new Map<string, string>();

  for (let i = 0; i < 32; i++) {
    const dni = String(28000000 + i * 137941).slice(0, 8);
    const firstName = pick(nombres, i);
    const lastName = pick(apellidos, i * 3 + 1);

    const member = await prisma.member.upsert({
      where: { gymId_dni: { gymId: gym.id, dni } },
      update: {},
      create: {
        gymId: gym.id,
        dni,
        firstName,
        lastName,
        email: `${firstName.toLowerCase()}.${lastName.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}@mail.com`,
        phone: `+54 11 4${String(1000000 + i * 4321).slice(0, 7)}`,
        birthDate: new Date(1985 + (i % 20), i % 12, ((i * 7) % 27) + 1),
        joinedAt: addDays(today, -((i * 23) % 400)),
        emergencyName: "Contacto de emergencia",
        emergencyPhone: "+54 11 4000-0000",
        suspended: i % 18 === 17,
      },
    });
    memberIds.push(member.id);

    const alreadyHasMembership = await prisma.membership.count({
      where: { memberId: member.id },
    });
    if (alreadyHasMembership > 0) {
      const latest = await prisma.membership.findFirst({
        where: { memberId: member.id },
        orderBy: { endDate: "desc" },
      });
      memberDiscipline.set(member.id, latest?.disciplineId ?? null);
      memberPlanName.set(
        member.id,
        latest?.disciplineId ? "Plan Individual" : "Pase Libre",
      );
      continue;
    }

    // Distribución: activos, por vencer y vencidos.
    const bucket = i % 10;
    const daysLeft = bucket <= 5 ? 10 + (i % 20) : bucket <= 7 ? (i % 6) + 1 : -(5 + (i % 40));
    const isFreePass = i % 3 === 0; // ~1 de cada 3 con Pase Libre, el resto Plan Individual
    const plan = isFreePass ? freePass : singleDiscipline;
    const discipline = isFreePass ? null : disciplineByName[pick(disciplineNames, i)];
    const endDate = addDays(today, daysLeft);
    const startDate = addDays(endDate, -plan.durationDays);

    // Un par de alumnos con descuento autorizado, para demostrar el campo.
    const hasDiscount = i % 11 === 0;
    const discountAmount = hasDiscount ? Math.round(Number(plan.price) * 0.15) : null;

    const membership = await prisma.membership.create({
      data: {
        gymId: gym.id,
        memberId: member.id,
        planId: plan.id,
        disciplineId: discipline?.id ?? null,
        startDate,
        endDate,
        price: Number(plan.price) - (discountAmount ?? 0),
        discountAmount,
        discountReason: hasDiscount ? "Descuento familiar autorizado" : null,
        status: "ACTIVE",
      },
    });

    memberDiscipline.set(member.id, discipline?.id ?? null);
    memberPlanName.set(member.id, isFreePass ? "Pase Libre" : `Plan Individual — ${discipline!.name}`);

    await prisma.payment.create({
      data: {
        gymId: gym.id,
        memberId: member.id,
        membershipId: membership.id,
        amount: membership.price,
        method: pick(methods, i),
        paidAt: startDate,
        concept: `Cuota ${plan.name}`,
        createdById: reception.id,
      },
    });

    // Asistencias de las últimas dos semanas, con método variado.
    for (let d = 0; d < 14; d++) {
      if ((i + d) % 3 !== 0 || daysLeft < 0) continue;
      const when = at(addDays(today, -d), 7 + ((i + d) % 13), (i * 7) % 60);
      const methodRoll = (i + d) % 4;
      await prisma.attendance.create({
        data: {
          gymId: gym.id,
          memberId: member.id,
          disciplineId: discipline?.id ?? null,
          planName: memberPlanName.get(member.id),
          checkedInAt: when,
          method: methodRoll === 0 ? "FRONT_DESK" : methodRoll === 1 ? "QR_KIOSK" : "DNI_KIOSK",
        },
      });
    }

    // Graduación inicial para quienes entrenan una disciplina puntual.
    if (discipline) {
      const ranks = ranksByDiscipline[discipline.name];
      const rank = pick(ranks, i);
      await prisma.graduation.create({
        data: {
          gymId: gym.id,
          memberId: member.id,
          disciplineId: discipline.id,
          rankId: rank.id,
          stripes: i % 4,
          grantedAt: addDays(today, -((i * 17) % 300)),
          grantedById: trainerByDiscipline[discipline.name].id,
          notes: "Graduación de ejemplo (seed).",
        },
      });
    }
  }

  // ------------------------------------------------------------- Reservas
  const upcoming = await prisma.classSession.findMany({
    where: { gymId: gym.id, startsAt: { gte: new Date() } },
    orderBy: { startsAt: "asc" },
    take: 25,
  });

  for (const [i, session] of upcoming.entries()) {
    const cupos = Math.min(session.capacity, 3 + (i % 8));
    for (let j = 0; j < cupos; j++) {
      const memberId = memberIds[(i * 5 + j * 3) % memberIds.length];
      await prisma.booking.upsert({
        where: { sessionId_memberId: { sessionId: session.id, memberId } },
        update: {},
        create: {
          gymId: gym.id,
          sessionId: session.id,
          memberId,
          source: j % 3 === 0 ? "ONLINE" : "FRONT_DESK",
        },
      });
    }
  }

  console.log(`\n✅ Seed completo para "${gym.name}"`);
  console.log(`   Alumnos: ${memberIds.length} · Disciplinas: ${disciplines.length} · Planes: ${plans.length}`);
  console.log(`\n   Ingresá al panel con:`);
  console.log(`   ${OWNER_EMAIL} / ${OWNER_PASSWORD}   (Dueño)`);
  console.log(`   recepcion@warriorschess.com / ${OWNER_PASSWORD}   (Recepción)\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
