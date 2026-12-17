"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { checkInAction, checkInByQrAction, type CheckInResult } from "@/lib/actions/attendance";
import { overdueLabel } from "@/lib/membership";
import { cn, dueLabel, formatDate, formatMoney } from "@/lib/utils";

/** Segundos que queda en pantalla el resultado antes de volver a escanear. */
const RESULT_SECONDS = 8;

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "borrar", "0", "ok"];

type Mode = "qr" | "dni";

export function CheckInKiosk({ gymName }: { gymName: string }) {
  const [mode, setMode] = useState<Mode>("qr");

  const [dniState, dniAction, dniPending] = useActionState<CheckInResult, FormData>(
    checkInAction,
    null,
  );
  const [qrState, qrAction, qrPending] = useActionState<CheckInResult, FormData>(
    checkInByQrAction,
    null,
  );

  // Se muestra siempre el resultado más reciente, sea de QR o de DNI.
  const result =
    (dniState?.at ?? 0) > (qrState?.at ?? 0) ? dniState : qrState ?? dniState;
  const pending = dniPending || qrPending;

  // El cartel se oculta solo a los pocos segundos y la cámara vuelve a
  // escanear: si no, el kiosco quedaba trabado mostrando al alumno anterior.
  const [hiddenAt, setHiddenAt] = useState<number | undefined>();
  const visible = result && result.at !== hiddenAt ? result : null;
  useEffect(() => {
    if (!result?.at) return;
    const at = result.at;
    const t = setTimeout(() => setHiddenAt(at), RESULT_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [result?.at]);

  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <p className="text-xs font-semibold tracking-[0.3em] text-brand-400 uppercase">
            {gymName}
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-white uppercase">
            Registrá tu asistencia
          </h1>
          <p className="mt-2 text-sm text-ink-400">
            Escaneá tu QR o ingresá tu DNI.
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-ink-900 p-1">
          <button
            type="button"
            onClick={() => setMode("qr")}
            className={cn(
              "rounded-lg py-2.5 text-sm font-bold uppercase transition-colors",
              mode === "qr" ? "bg-brand-600 text-white" : "text-ink-400 hover:text-white",
            )}
          >
            Código QR
          </button>
          <button
            type="button"
            onClick={() => setMode("dni")}
            className={cn(
              "rounded-lg py-2.5 text-sm font-bold uppercase transition-colors",
              mode === "dni" ? "bg-brand-600 text-white" : "text-ink-400 hover:text-white",
            )}
          >
            DNI
          </button>
        </div>

        {visible && (
          <ResultCard key={visible.at} result={visible} onClose={() => setHiddenAt(visible.at)} />
        )}

        {mode === "qr" ? (
          <QrPanel action={qrAction} paused={pending || Boolean(visible)} />
        ) : (
          <DniPanel action={dniAction} pending={pending} active={mode === "dni"} />
        )}

        <p className="mt-6 text-center text-xs text-ink-600">
          <Link href="/" className="hover:text-ink-300">
            Volver al sitio
          </Link>
        </p>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- QR

function QrPanel({
  action,
  paused,
}: {
  action: (form: FormData) => void;
  paused: boolean;
}) {
  const containerId = "qr-reader";
  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastScanRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    import("html5-qrcode").then(({ Html5Qrcode }) => {
      if (cancelled) return;
      const scanner = new Html5Qrcode(containerId);
      scannerRef.current = scanner;

      scanner
        .start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decoded) => {
            // Evita reenviar el mismo QR varias veces por segundo mientras sigue
            // encuadrado en la cámara.
            const now = Date.now();
            if (now - lastScanRef.current < 4000) return;
            lastScanRef.current = now;
            const form = new FormData();
            form.set("qrToken", decoded);
            action(form);
          },
          () => {
            // Frames sin QR detectado: no es un error, se ignora.
          },
        )
        .catch(() => setError("No pudimos acceder a la cámara. Probá con el DNI."));
    });

    return () => {
      cancelled = true;
      const scanner = scannerRef.current;
      if (!scanner) return;
      // stop() tira una excepción sincrónica (no una promesa rechazada) si la
      // cámara nunca llegó a iniciar, así que hay que envolverlo en try/catch.
      try {
        scanner
          .stop()
          .then(() => scanner.clear())
          .catch(() => {});
      } catch {
        try {
          scanner.clear();
        } catch {
          // No había nada que limpiar.
        }
      }
    };
  }, [action]);

  useEffect(() => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    if (paused) scanner.pause(true);
    else {
      try {
        scanner.resume();
      } catch {
        // Todavía no terminó de iniciar; se ignora.
      }
    }
  }, [paused]);

  return (
    <div className="card overflow-hidden p-4">
      <div id={containerId} className="mx-auto overflow-hidden rounded-xl bg-ink-950" />
      {error ? (
        <p className="mt-3 text-center text-sm text-rose-400">{error}</p>
      ) : (
        <p className="mt-3 text-center text-xs text-ink-500">
          Mantené el QR centrado frente a la cámara.
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------- DNI

function DniPanel({
  action,
  pending,
  active,
}: {
  action: (form: FormData) => void;
  pending: boolean;
  active: boolean;
}) {
  const [dni, setDni] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const press = (key: string) => {
    if (key === "borrar") return setDni((v) => v.slice(0, -1));
    if (key === "ok") return formRef.current?.requestSubmit();
    setDni((v) => (v.length >= 9 ? v : v + key));
  };

  // Teclado físico de la PC de recepción, además del teclado en pantalla.
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") press(e.key);
      else if (e.key === "Backspace") press("borrar");
      else if (e.key === "Enter") press("ok");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    if (!pending) {
      setDni("");
    }
  }, [pending]);

  return (
    <form ref={formRef} action={action} className="card p-5">
      <input type="hidden" name="dni" value={dni} />

      <div
        className={cn(
          "mb-5 flex h-16 items-center justify-center rounded-xl border-2 bg-ink-950 text-3xl font-black tracking-[0.2em] text-white",
          dni ? "border-brand-600" : "border-ink-800",
        )}
      >
        {dni || <span className="text-ink-700">DNI</span>}
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            disabled={pending}
            className={cn(
              "h-16 rounded-xl text-xl font-bold transition-colors disabled:opacity-50",
              k === "ok"
                ? "bg-emerald-600 text-white hover:bg-emerald-500"
                : k === "borrar"
                  ? "bg-ink-800 text-ink-300 hover:bg-ink-700"
                  : "bg-ink-900 text-white ring-1 ring-ink-700 ring-inset hover:bg-ink-800",
            )}
          >
            {k === "ok" ? "✓" : k === "borrar" ? "←" : k}
          </button>
        ))}
      </div>

      {pending && <p className="mt-4 text-center text-sm text-ink-400">Verificando…</p>}
      <p className="mt-3 text-center text-xs text-ink-600">
        También podés escribir con el teclado de la PC.
      </p>
    </form>
  );
}

// --------------------------------------------------------------- Resultado

type Light = "green" | "yellow" | "red";

/**
 * Semáforo de la cuota: verde = al día, amarillo = vence en 7 días o menos,
 * rojo = vencida, con deuda, suspendida o DNI/QR no reconocido.
 */
function lightOf(result: NonNullable<CheckInResult>): Light {
  if (result.status === "ACTIVE") return "green";
  if (result.status === "EXPIRING") return "yellow";
  return "red";
}

const LIGHT_STYLES: Record<Light, { box: string; title: string; chip: string }> = {
  green: {
    box: "border-emerald-500/60 bg-emerald-600/15",
    title: "text-emerald-300",
    chip: "bg-emerald-500 text-emerald-950",
  },
  yellow: {
    box: "border-amber-400/70 bg-amber-500/15",
    title: "text-amber-300",
    chip: "bg-amber-400 text-amber-950",
  },
  red: {
    box: "border-rose-500/70 bg-rose-600/15",
    title: "text-rose-300",
    chip: "bg-rose-500 text-white",
  },
};

function ResultCard({
  result,
  onClose,
}: {
  result: NonNullable<CheckInResult>;
  onClose: () => void;
}) {
  const light = lightOf(result);
  const styles = LIGHT_STYLES[light];
  const hasDue = result.endDate !== undefined && result.daysLeft !== undefined;

  return (
    <button
      type="button"
      onClick={onClose}
      className={cn(
        "animate-fade-up mb-5 block w-full rounded-2xl border-2 p-5 text-center",
        styles.box,
      )}
    >
      {result.photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={result.photoUrl}
          alt=""
          className="mx-auto mb-3 size-24 rounded-full object-cover ring-4 ring-white/10"
        />
      )}
      {result.memberName && (
        <p className="text-2xl font-black text-white uppercase">{result.memberName}</p>
      )}
      <p className={cn("mt-1 text-lg font-black uppercase", styles.title)}>{result.title}</p>
      <p className="mt-1 text-sm text-ink-200">{result.detail}</p>

      {result.planLabel && <p className="mt-3 text-xs text-ink-400">{result.planLabel}</p>}
      {result.className && <p className="mt-1 text-xs text-ink-400">Clase: {result.className}</p>}

      {result.debt && (
        <p className="mt-4">
          <span className="inline-block rounded-full bg-rose-500 px-4 py-1.5 text-base font-black text-white uppercase">
            Debe {formatMoney(result.debt)}
          </span>
        </p>
      )}

      {hasDue && (
        <div className="mt-4 space-y-2">
          <span
            className={cn(
              "inline-block rounded-full px-4 py-1.5 text-base font-black uppercase",
              styles.chip,
            )}
          >
            {result.status === "INACTIVE" ? overdueLabel(result.overdueDays) : dueLabel(result.daysLeft!)}
          </span>
          <p className="text-sm text-ink-300">
            {result.daysLeft! < 0 ? "Venció el " : result.debt ? "Cuota hasta el " : "Vence el "}
            <span className="font-bold text-white">{formatDate(result.endDate!)}</span>
          </p>
        </div>
      )}
      {result.status && !hasDue && (
        <span className={cn("mt-4 inline-block rounded-full px-4 py-1.5 text-sm font-black uppercase", styles.chip)}>
          Sin cuota registrada
        </span>
      )}
    </button>
  );
}
