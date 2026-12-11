"use client";

import { useActionState } from "react";

import { loginAction } from "@/lib/actions/auth";
import { idle } from "@/lib/actions/types";
import { Alert, Field, Input } from "./ui";
import { SubmitButton } from "./submit-button";

export function LoginForm() {
  const [state, action] = useActionState(loginAction, idle);

  return (
    <form action={action} className="card space-y-4 p-6">
      <Field label="Email">
        <Input name="email" type="email" autoComplete="username" required autoFocus />
      </Field>
      <Field label="Contraseña">
        <Input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>

      {state.error && <Alert tone="error">{state.error}</Alert>}

      <SubmitButton className="w-full" pendingLabel="Ingresando…">
        Ingresar
      </SubmitButton>

      <details className="pt-1">
        <summary className="cursor-pointer text-xs text-ink-500 hover:text-ink-300">
          ¿Olvidaste tu contraseña?
        </summary>
        <div className="mt-2 space-y-2 rounded-lg bg-ink-900 p-3 text-xs text-ink-400">
          <p>
            Si sos parte del equipo, pedile al dueño que te la reinicie desde{" "}
            <span className="text-ink-200">Panel → Equipo</span>.
          </p>
          <p>
            Si sos el dueño, quien administra el servidor puede reiniciarla con el
            comando{" "}
            <code className="rounded bg-ink-950 px-1 py-0.5 text-ink-300">
              npm run reset-password -- tu@email.com
            </code>
            .
          </p>
        </div>
      </details>
    </form>
  );
}
