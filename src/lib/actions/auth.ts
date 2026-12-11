"use server";

import { redirect } from "next/navigation";

import { authenticate, createSession, destroySession } from "../auth";
import {
  clearFailures,
  clientIp,
  isRateLimited,
  recordFailure,
  TOO_MANY_ATTEMPTS,
} from "../rate-limit";
import { fail, str, type ActionState } from "./types";

export async function loginAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const email = str(form, "email");
  const password = str(form, "password");

  if (!email || !password) return fail("Completá email y contraseña.");

  // Freno a la prueba de contraseñas por fuerza bruta.
  const key = `${await clientIp()}|${email.toLowerCase()}`;
  const { limited } = await isRateLimited("login", key);
  if (limited) return fail(TOO_MANY_ATTEMPTS);

  const user = await authenticate(email, password);
  if (!user) {
    await recordFailure("login", key);
    return fail("Email o contraseña incorrectos.");
  }

  await clearFailures("login", key);
  await createSession(user);
  redirect("/admin");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
