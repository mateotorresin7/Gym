import Image from "next/image";
import Link from "next/link";

import { buttonClass } from "@/components/ui";
import { getGym } from "@/lib/gym";
import { listClasses, listDisciplines, listPlans, upcomingSessions } from "@/lib/queries";
import { cn, formatMoney, formatTime, formatWeekday } from "@/lib/utils";

export const dynamic = "force-dynamic";

const GALLERY = [
  {
    url: "https://images.unsplash.com/photo-1549719386-74dfcbf7dbed?auto=format&fit=crop&w=1200&q=80",
    caption: "Ring de boxeo",
    span: "md:col-span-2 md:row-span-2",
  },
  {
    url: "https://images.unsplash.com/photo-1555597673-b21d5c935865?auto=format&fit=crop&w=800&q=80",
    caption: "Tatami de Jiu-Jitsu",
    span: "",
  },
  {
    url: "https://images.unsplash.com/photo-1517438476312-10d79c0777c2?auto=format&fit=crop&w=800&q=80",
    caption: "Jaula de MMA",
    span: "",
  },
  {
    url: "https://images.unsplash.com/photo-1583473848882-f9a5bc7fd2ee?auto=format&fit=crop&w=800&q=80",
    caption: "Área de Muay Thai",
    span: "",
  },
  {
    url: "https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?auto=format&fit=crop&w=800&q=80",
    caption: "Vestuarios",
    span: "",
  },
];

const BENEFITS = [
  {
    title: "Entrá con tu QR",
    text: "Mostrá tu código en recepción y tu asistencia queda registrada al instante, con tu disciplina o Pase Libre.",
  },
  {
    title: "Tu cuota, siempre clara",
    text: "Al marcar tu asistencia el sistema te avisa cuántos días te quedan antes de renovar.",
  },
  {
    title: "Profesores de verdad",
    text: "Seguimiento de tu progreso y de tus graduaciones en cada disciplina que entrenás.",
  },
];

export default async function HomePage() {
  const [gym, plans, classes, sessions, disciplines] = await Promise.all([
    getGym(),
    listPlans(true),
    listClasses(true),
    upcomingSessions(3),
    listDisciplines(true),
  ]);

  const next = sessions.slice(0, 6);

  return (
    <>
      {/* ---------------------------------------------------------- Hero */}
      <section className="relative isolate overflow-hidden">
        <Image
          src={
            gym.heroUrl ??
            "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=2000&q=80"
          }
          alt=""
          fill
          priority
          className="-z-10 object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink-950/85 via-ink-950/80 to-ink-950" />

        <div className="container-page flex min-h-[78vh] flex-col justify-center py-24">
          <p className="mb-4 inline-flex w-fit items-center gap-2 rounded-full border border-brand-500/40 bg-brand-500/10 px-3 py-1 text-xs font-semibold tracking-widest text-brand-300 uppercase">
            {gym.address ?? "Tu academia de artes marciales"}
          </p>
          <h1 className="max-w-3xl text-5xl font-black tracking-tight text-white uppercase sm:text-6xl lg:text-7xl">
            {gym.tagline ?? "Entrená fuerte. Viví mejor."}
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ink-300">
            Boxeo, Jiu-Jitsu, MMA y Muay Thai con profesores de verdad. Reservá tu
            turno online y registrá tu asistencia con QR o DNI al entrar.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/clases" className={buttonClass({ size: "lg" })}>
              Ver horarios y reservar
            </Link>
            <Link href="/prueba" className={buttonClass({ variant: "outline", size: "lg" })}>
              Clase de prueba
            </Link>
            <Link
              href="#planes"
              className={buttonClass({ variant: "ghost", size: "lg" })}
            >
              Conocer los planes
            </Link>
          </div>

          <dl className="mt-14 grid max-w-2xl grid-cols-3 gap-6 border-t border-ink-800/70 pt-8">
            {[
              { k: `${disciplines.length}`, v: "disciplinas" },
              { k: `${sessions.length}`, v: "turnos esta semana" },
              { k: "7 a 23 h", v: "de lunes a sábado" },
            ].map((s) => (
              <div key={s.v}>
                <dt className="text-2xl font-black text-white sm:text-3xl">{s.k}</dt>
                <dd className="text-xs tracking-wide text-ink-400 uppercase">{s.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* -------------------------------------------------- Beneficios */}
      <section className="border-y border-ink-800 bg-ink-900/40">
        <div className="container-page grid gap-8 py-12 md:grid-cols-3">
          {BENEFITS.map((b) => (
            <div key={b.title}>
              <h3 className="text-sm font-bold tracking-wide text-white uppercase">
                {b.title}
              </h3>
              <p className="mt-2 text-sm text-ink-400">{b.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------- Disciplinas */}
      <section id="disciplinas" className="container-page py-20">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="label">Entrenamientos</p>
            <h2 className="text-3xl font-black tracking-tight text-white uppercase sm:text-4xl">
              Nuestras clases
            </h2>
          </div>
          <Link href="/clases" className={buttonClass({ variant: "outline" })}>
            Ver grilla completa
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {classes.map((c) => (
            <article
              key={c.id}
              className="group relative overflow-hidden rounded-2xl border border-ink-800"
            >
              <div className="relative h-56">
                <Image
                  src={
                    c.imageUrl ??
                    "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1200&q=80"
                  }
                  alt={c.name}
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/50 to-transparent" />
              </div>
              <div className="absolute inset-x-0 bottom-0 p-5">
                <span
                  className="mb-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase"
                  style={{ backgroundColor: `${c.color}22`, color: c.color }}
                >
                  {c.discipline.name}
                </span>
                <h3 className="text-xl font-black text-white uppercase">{c.name}</h3>
                <p className="mt-1 line-clamp-2 text-sm text-ink-300">{c.description}</p>
                <p className="mt-2 text-xs text-ink-400">
                  {c.durationMin} min · {c.capacity} lugares
                  {c.trainer ? ` · ${c.trainer.name}` : ""}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------- Próximos turnos */}
      {next.length > 0 && (
        <section className="border-y border-ink-800 bg-ink-900/40">
          <div className="container-page py-16">
            <p className="label">Agenda</p>
            <h2 className="mb-8 text-3xl font-black tracking-tight text-white uppercase">
              Próximos turnos
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {next.map((s) => {
                const left = s.capacity - s._count.bookings;
                return (
                  <Link
                    key={s.id}
                    href="/clases"
                    className="card flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:border-brand-600/60"
                  >
                    <div>
                      <p className="font-semibold text-white">{s.gymClass.name}</p>
                      <p className="text-xs text-ink-400 capitalize">
                        {formatWeekday(s.startsAt)} · {formatTime(s.startsAt)} h
                        {s.trainer ? ` · ${s.trainer.name}` : ""}
                      </p>
                    </div>
                    <span
                      className={
                        left > 0
                          ? "text-xs font-semibold text-emerald-400"
                          : "text-xs font-semibold text-rose-400"
                      }
                    >
                      {left > 0 ? `${left} cupos` : "Completo"}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* -------------------------------------------------- Planes */}
      <section id="planes" className="container-page py-20">
        <p className="label">Membresías</p>
        <h2 className="mb-3 text-3xl font-black tracking-tight text-white uppercase sm:text-4xl">
          Elegí tu plan
        </h2>
        <p className="mb-10 max-w-xl text-sm text-ink-400">
          Sin permanencia mínima. Podés cambiar de plan cuando quieras hablando con
          recepción.
        </p>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((p) => (
            <div
              key={p.id}
              className={
                p.featured
                  ? "card relative flex flex-col p-6 ring-2 ring-brand-600"
                  : "card flex flex-col p-6"
              }
            >
              {p.featured && (
                <span className="absolute -top-3 left-6 rounded-full bg-brand-600 px-3 py-1 text-[11px] font-bold tracking-wider text-white uppercase">
                  Más elegido
                </span>
              )}
              <h3 className="text-lg font-black text-white uppercase">{p.name}</h3>
              <p className="mt-1 min-h-10 text-sm text-ink-400">{p.description}</p>
              <p className="mt-4 text-3xl font-black text-white">
                {formatMoney(p.price)}
                <span className="text-sm font-medium text-ink-500">
                  {" "}
                  /
                  {p.durationMonths === 1
                    ? "mes"
                    : p.durationMonths
                      ? `${p.durationMonths} meses`
                      : `${p.durationDays} días`}
                </span>
              </p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm text-ink-300">
                <li>✓ {p.weeklyQuota ? `${p.weeklyQuota} clases por semana` : "Acceso libre"}</li>
                {p.maxMembers > 1 && <li>✓ Hasta {p.maxMembers} personas</li>}
                <li>✓ Reserva de turnos online</li>
                <li>✓ Seguimiento de asistencias</li>
              </ul>
              <Link
                href="#contacto"
                className={cn(
                  buttonClass({ variant: p.featured ? "primary" : "secondary" }),
                  "mt-6",
                )}
              >
                Quiero este plan
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------- Instalaciones */}
      <section id="instalaciones" className="container-page pb-20">
        <p className="label">La academia</p>
        <h2 className="mb-8 text-3xl font-black tracking-tight text-white uppercase sm:text-4xl">
          Instalaciones
        </h2>
        <div className="grid auto-rows-[180px] grid-cols-2 gap-3 md:grid-cols-4">
          {GALLERY.map((g) => (
            <div
              key={g.url}
              className={`group relative overflow-hidden rounded-xl border border-ink-800 ${g.span}`}
            >
              <Image
                src={g.url}
                alt={g.caption}
                fill
                sizes="(max-width: 768px) 50vw, 25vw"
                className="object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-ink-950/90 to-transparent" />
              <p className="absolute bottom-3 left-4 text-sm font-semibold text-white">
                {g.caption}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------- CTA */}
      <section className="border-t border-ink-800 bg-gradient-to-b from-ink-900/60 to-ink-950">
        <div className="container-page flex flex-col items-center gap-5 py-16 text-center">
          <h2 className="max-w-2xl text-3xl font-black tracking-tight text-white uppercase sm:text-4xl">
            Primera clase de prueba sin cargo
          </h2>
          <p className="max-w-lg text-sm text-ink-400">
            Vení a conocernos, entrená una clase y decidí después. Te esperamos.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/prueba" className={buttonClass({ size: "lg" })}>
              Pedir mi clase de prueba
            </Link>
            {gym.whatsapp && (
              <a
                href={`https://wa.me/${gym.whatsapp}`}
                target="_blank"
                rel="noreferrer"
                className={buttonClass({ variant: "outline", size: "lg" })}
              >
                Hablar con el equipo
              </a>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
