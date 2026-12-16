"use client";

import { startTransition, type FormEvent } from "react";

/**
 * Para `<form onSubmit={...}>` en vez de `<form action={...}>`.
 *
 * Con `action`, React vacía el formulario después de cada envío, incluso si
 * volvió con error: se perdía lo escrito y los desplegables controlados
 * mostraban (y mandaban) la primera opción en lugar de la elegida.
 * `pending` sale del tercer valor de useActionState: useFormStatus no se entera.
 */
export function keepValues(action: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    startTransition(() => action(form));
  };
}
