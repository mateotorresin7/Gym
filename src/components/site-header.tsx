"use client";

import Link from "next/link";
import { useState } from "react";

import { buttonClass } from "./ui";
import { cn } from "@/lib/utils";

const links = [
  { href: "/#disciplinas", label: "Disciplinas" },
  { href: "/clases", label: "Horarios" },
  { href: "/prueba", label: "Clase de prueba" },
  { href: "/#planes", label: "Planes" },
  { href: "/#instalaciones", label: "La academia" },
  { href: "/#contacto", label: "Contacto" },
];

export function SiteHeader({ gymName }: { gymName: string }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-ink-800/80 bg-ink-950/85 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-brand-600 text-sm font-black text-white">
            {gymName.charAt(0)}
          </span>
          <span className="text-base font-black tracking-tight text-white uppercase">
            {gymName}
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-ink-300 transition-colors hover:bg-ink-900 hover:text-white"
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Link href="/login" className={buttonClass({ variant: "ghost", size: "sm" })}>
            Panel
          </Link>
          <Link href="/checkin" className={buttonClass({ size: "sm" })}>
            Registrar asistencia
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Abrir menú"
          className="grid size-10 place-items-center rounded-lg border border-ink-700 text-ink-200 md:hidden"
        >
          <span className="text-lg leading-none">{open ? "✕" : "☰"}</span>
        </button>
      </div>

      <div
        className={cn(
          "border-t border-ink-800 md:hidden",
          open ? "block" : "hidden",
        )}
      >
        <div className="container-page flex flex-col gap-1 py-3">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-ink-200 hover:bg-ink-900"
            >
              {l.label}
            </Link>
          ))}
          <div className="mt-2 flex gap-2">
            <Link href="/checkin" className={cn(buttonClass({ size: "sm" }), "flex-1")}>
              Asistencia
            </Link>
            <Link
              href="/login"
              className={cn(buttonClass({ variant: "secondary", size: "sm" }), "flex-1")}
            >
              Panel
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
