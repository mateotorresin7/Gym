"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Role } from "@prisma/client";

import { cn } from "@/lib/utils";

type Item = { href: string; label: string; icon: string; roles?: Role[] };

const ITEMS: Item[] = [
  { href: "/admin", label: "Resumen", icon: "◧" },
  { href: "/admin/socios", label: "Alumnos", icon: "☰" },
  { href: "/admin/turnos", label: "Turnos", icon: "🗓" },
  { href: "/admin/asistencias", label: "Asistencias", icon: "✓" },
  { href: "/admin/prueba", label: "Clases de prueba", icon: "☆" },
  { href: "/admin/graduaciones", label: "Graduaciones", icon: "🥋" },
  { href: "/admin/clases", label: "Clases", icon: "◎", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/disciplinas", label: "Disciplinas", icon: "◆", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/profesores", label: "Profesores", icon: "♟", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/profesores/yo", label: "Mis clases", icon: "♟", roles: ["TRAINER"] },
  { href: "/admin/pagos", label: "Pagos", icon: "$", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/seguros", label: "Seguro ECCO", icon: "✚", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/ventas", label: "Ventas", icon: "🛒", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/inventario", label: "Inventario", icon: "▦", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/gastos", label: "Gastos", icon: "↧", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/informes", label: "Informes", icon: "▤", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/promociones", label: "Promociones", icon: "%", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/correos", label: "Correos", icon: "✉", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/planes", label: "Planes", icon: "★", roles: ["OWNER", "ADMIN"] },
  { href: "/admin/equipo", label: "Equipo", icon: "◍", roles: ["OWNER"] },
];

/** En la barra inferior del celular entran cuatro; el resto va en "Más". */
const TAB_COUNT = 4;

function visibleItems(role: Role) {
  return ITEMS.filter((i) => !i.roles || i.roles.includes(role));
}

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

// --------------------------------------------------------------- Escritorio

export function AdminNav({ role }: { role: Role }) {
  const pathname = usePathname();

  return (
    <nav className="hidden lg:flex lg:flex-col lg:gap-1">
      {visibleItems(role).map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={cn(
            "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
            isActive(pathname, item.href)
              ? "bg-brand-600/15 text-brand-300 ring-1 ring-brand-600/30 ring-inset"
              : "text-ink-400 hover:bg-ink-900 hover:text-white",
          )}
        >
          <span className="w-4 text-center text-xs opacity-70">{item.icon}</span>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

// ------------------------------------------------------------------ Celular

/**
 * Barra fija abajo, como una app: las cuatro secciones del día a día a un
 * toque y las demás en un panel "Más". Reemplaza a la tira horizontal, que
 * obligaba a arrastrar para llegar a Pagos o Equipo.
 */
export function AdminTabBar({ role }: { role: Role }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const items = visibleItems(role);
  const tabs = items.slice(0, TAB_COUNT);
  const rest = items.slice(TAB_COUNT);

  // Al cambiar de pantalla, el panel se cierra solo.
  useEffect(() => setOpen(false), [pathname]);

  const restActive = rest.some((i) => isActive(pathname, i.href));

  return (
    <>
      {open && (
        <div
          role="presentation"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-ink-950/70 backdrop-blur-sm lg:hidden"
        />
      )}

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-50 border-t border-ink-800 bg-ink-950/95 backdrop-blur lg:hidden">
        {open && rest.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 border-b border-ink-800 p-3">
            {rest.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium",
                  isActive(pathname, item.href)
                    ? "bg-brand-600/15 text-brand-300 ring-1 ring-brand-600/30 ring-inset"
                    : "bg-ink-900 text-ink-300",
                )}
              >
                <span className="w-4 text-center text-xs opacity-70">{item.icon}</span>
                {item.label}
              </Link>
            ))}
            <Link
              href="/checkin"
              target="_blank"
              className="col-span-2 flex min-h-11 items-center gap-2.5 rounded-lg bg-ink-900 px-3 text-sm font-medium text-ink-300"
            >
              <span className="w-4 text-center text-xs opacity-70">▣</span>
              Abrir kiosco ↗
            </Link>
          </div>
        )}

        <div className="flex items-stretch">
          {tabs.map((item) => {
            const active = isActive(pathname, item.href) && !open;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] font-semibold transition-colors",
                  active ? "text-brand-400" : "text-ink-500",
                )}
              >
                <span className="text-base leading-none">{item.icon}</span>
                {item.label}
              </Link>
            );
          })}

          {rest.length > 0 && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className={cn(
                "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] font-semibold transition-colors",
                open || restActive ? "text-brand-400" : "text-ink-500",
              )}
            >
              <span className="text-base leading-none">{open ? "✕" : "⋯"}</span>
              Más
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
