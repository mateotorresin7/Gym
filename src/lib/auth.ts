import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";

import { prisma } from "./prisma";

const COOKIE = "gymcore_session";
const MAX_AGE = 60 * 60 * 12; // 12 horas

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error("Falta la variable de entorno AUTH_SECRET");
  return new TextEncoder().encode(value);
}

export type SessionUser = {
  id: string;
  gymId: string;
  name: string;
  email: string;
  role: Role;
};

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash);
}

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());

  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE);
}

/** Usuario de la sesión actual, o null. Cacheado por request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return {
      id: payload.id as string,
      gymId: payload.gymId as string,
      name: payload.name as string,
      email: payload.email as string,
      role: payload.role as Role,
    };
  } catch {
    return null;
  }
});

/** Exige sesión (y opcionalmente un rol). Redirige al login si no cumple. */
export async function requireUser(roles?: Role[]): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect("/admin?error=sin-permisos");
  return user;
}

export const STAFF_ROLES: Role[] = ["OWNER", "ADMIN", "TRAINER"];
export const MANAGER_ROLES: Role[] = ["OWNER", "ADMIN"];

/** Autentica por email + contraseña dentro de un gimnasio. */
export async function authenticate(email: string, password: string) {
  const user = await prisma.user.findFirst({
    where: { email: email.trim().toLowerCase(), active: true, canLogin: true },
  });
  if (!user) return null;

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  return {
    id: user.id,
    gymId: user.gymId,
    name: user.name,
    email: user.email,
    role: user.role,
  } satisfies SessionUser;
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Dueño",
  ADMIN: "Recepción",
  TRAINER: "Entrenador",
  MEMBER: "Socio",
};
