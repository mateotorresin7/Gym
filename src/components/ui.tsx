import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

// ------------------------------------------------------------------ Botones

const variants = {
  primary:
    "bg-brand-600 text-white hover:bg-brand-500 focus-visible:ring-brand-400 shadow-lg shadow-brand-900/30",
  secondary:
    "bg-ink-800 text-ink-100 hover:bg-ink-700 focus-visible:ring-ink-500 border border-ink-700",
  ghost: "text-ink-300 hover:text-white hover:bg-ink-800 focus-visible:ring-ink-600",
  danger:
    "bg-rose-950 text-rose-300 border border-rose-900 hover:bg-rose-900 hover:text-rose-100 focus-visible:ring-rose-700",
  outline:
    "border border-ink-600 text-ink-100 hover:border-brand-500 hover:text-white focus-visible:ring-brand-500",
} as const;

// En celular los botones son un poco más altos: menos de 36 px es difícil de
// tocar con el pulgar.
const sizes = {
  sm: "h-9 px-3 text-xs sm:h-8",
  md: "h-11 px-4 text-sm sm:h-10",
  lg: "h-12 px-6 text-base",
} as const;

type ButtonStyleProps = {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export const buttonClass = ({ variant = "primary", size = "md" }: ButtonStyleProps = {}) =>
  cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950",
    "disabled:opacity-50 disabled:pointer-events-none",
    variants[variant],
    sizes[size],
  );

export function Button({
  variant,
  size,
  className,
  ...props
}: ComponentProps<"button"> & ButtonStyleProps) {
  return <button className={cn(buttonClass({ variant, size }), className)} {...props} />;
}

export function LinkButton({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & ButtonStyleProps) {
  return <Link className={cn(buttonClass({ variant, size }), className)} {...props} />;
}

// ------------------------------------------------------------------ Contenedores

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("card", className)} {...props} />;
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-ink-800 px-4 py-3.5 sm:px-5 sm:py-4">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-wide text-white uppercase">{title}</h2>
        {description && <p className="mt-1 text-sm text-ink-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Badge({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        "bg-ink-800 text-ink-200 ring-ink-700",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <p className="text-sm font-semibold text-ink-200">{title}</p>
      {description && <p className="max-w-sm text-sm text-ink-500">{description}</p>}
      {action}
    </div>
  );
}

// ------------------------------------------------------------------ Formularios

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn("input-base", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn("input-base", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn("input-base", className)} {...props} />;
}

export function Checkbox({
  label,
  className,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label className={cn("flex items-center gap-2 text-sm text-ink-200", className)}>
      <input
        type="checkbox"
        className="size-4 rounded border-ink-600 bg-ink-900 text-brand-600 accent-brand-600"
        {...props}
      />
      {label}
    </label>
  );
}

export function Alert({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "error";
  children: ReactNode;
}) {
  if (!children) return null;
  const tones = {
    info: "bg-sky-500/10 text-sky-300 ring-sky-500/30",
    success: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30",
    error: "bg-rose-500/10 text-rose-300 ring-rose-500/30",
  };
  return (
    <div className={cn("rounded-lg px-3 py-2 text-sm ring-1 ring-inset", tones[tone])}>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ Tablas

export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn("w-full text-left text-sm", className)} {...props} />
    </div>
  );
}

/**
 * Las tablas del panel tienen demasiadas columnas para un celular: de `md`
 * para abajo se esconden y cada página muestra en su lugar una lista de
 * tarjetas (`MobileList`) con los mismos datos.
 */
export function DesktopTable({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("hidden md:block", className)} {...props} />;
}

export function MobileList({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul className={cn("divide-y divide-ink-850 md:hidden", className)} {...props} />
  );
}

export function MobileItem({ className, ...props }: ComponentProps<"li">) {
  return <li className={cn("space-y-1 px-4 py-3", className)} {...props} />;
}

/** Primera línea de una tarjeta: título a la izquierda, dato fuerte a la derecha. */
export function MobileItemTop({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex items-start justify-between gap-3", className)}
      {...props}
    />
  );
}

/** Línea secundaria con los datos que en escritorio son columnas. */
export function MobileMeta({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-xs text-ink-500", className)} {...props} />;
}

export function Th({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      className={cn(
        "border-b border-ink-800 px-4 py-3 text-xs font-semibold tracking-wide text-ink-400 uppercase",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return (
    <td className={cn("border-b border-ink-850 px-4 py-3 text-ink-200", className)} {...props} />
  );
}
