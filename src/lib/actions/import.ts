"use server";

import { revalidatePath } from "next/cache";

import { MANAGER_ROLES, requireUser } from "../auth";
import { getGym } from "../gym";
import {
  IMPORT_FIELDS,
  type ImportField,
  type Mapping,
} from "../import-fields";
import { parseDate, parseSheet, suggestMapping } from "../import-parser";
import { prisma } from "../prisma";
import { addDays, addMonths, normalizeDni } from "../utils";
import { str } from "./types";

/** Tope por archivo, para que la importación entre en el tiempo de una request. */
const MAX_ROWS = 2000;

// ---------------------------------------------------------------- Paso 1: análisis

export type AnalysisState = {
  ok?: boolean;
  error?: string;
  fileName?: string;
  headers?: string[];
  mapping?: Mapping;
  sample?: Record<string, string>[];
  totalRows?: number;
};

export async function analyzeImportAction(
  _prev: AnalysisState,
  form: FormData,
): Promise<AnalysisState> {
  await requireUser(MANAGER_ROLES);

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { error: "Elegí un archivo .csv o .xlsx." };

  try {
    const { headers, rows } = await parseSheet(file);

    if (headers.length === 0)
      return { error: "No pudimos leer los encabezados. ¿La primera fila tiene los títulos de cada columna?" };
    if (rows.length === 0) return { error: "El archivo no tiene filas con datos." };
    if (rows.length > MAX_ROWS)
      return {
        error: `El archivo tiene ${rows.length} filas y el máximo por importación es ${MAX_ROWS}. Partilo en varios archivos.`,
      };

    return {
      ok: true,
      fileName: file.name,
      headers,
      mapping: suggestMapping(headers),
      sample: rows.slice(0, 5),
      totalRows: rows.length,
    };
  } catch (e) {
    return {
      error:
        e instanceof Error
          ? `No pudimos leer el archivo: ${e.message}`
          : "No pudimos leer el archivo.",
    };
  }
}

// ---------------------------------------------------------------- Paso 2: importación

export type RowIssue = { row: number; dni: string; detail: string };

type RowResult = {
  action?: "created" | "updated" | "skipped";
  issue?: RowIssue;
  membership?: boolean;
};

export type ImportState = {
  ok?: boolean;
  error?: string;
  created?: number;
  updated?: number;
  skipped?: number;
  memberships?: number;
  issues?: RowIssue[];
};

export async function runImportAction(
  _prev: ImportState,
  form: FormData,
): Promise<ImportState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { error: "Se perdió el archivo. Volvé a elegirlo." };

  const onDuplicate = str(form, "onDuplicate") || "skip"; // skip | update
  const defaultPlanId = str(form, "defaultPlanId");

  const mapping: Mapping = {};
  for (const field of IMPORT_FIELDS) {
    const column = str(form, `map_${field.key}`);
    if (column) mapping[field.key] = column;
  }
  for (const field of IMPORT_FIELDS) {
    if (field.required && !mapping[field.key])
      return { error: `Falta indicar qué columna es "${field.label}".` };
  }

  let rows: Record<string, string>[];
  try {
    rows = (await parseSheet(file)).rows;
  } catch {
    return { error: "No pudimos leer el archivo." };
  }
  if (rows.length > MAX_ROWS)
    return { error: `El archivo supera las ${MAX_ROWS} filas.` };

  const plans = await prisma.plan.findMany({ where: { gymId: gym.id } });
  const planByName = new Map(plans.map((p) => [p.name.trim().toLowerCase(), p]));
  const defaultPlan = plans.find((p) => p.id === defaultPlanId) ?? null;

  const disciplines = await prisma.discipline.findMany({ where: { gymId: gym.id } });
  const disciplineByName = new Map(disciplines.map((d) => [d.name.trim().toLowerCase(), d]));

  const existing = await prisma.member.findMany({
    where: { gymId: gym.id },
    select: { id: true, dni: true },
  });
  const existingByDni = new Map(existing.map((m) => [m.dni, m.id]));

  const issues: RowIssue[] = [];
  const seen = new Set<string>();
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let memberships = 0;

  const get = (row: Record<string, string>, field: ImportField) => {
    const column = mapping[field];
    return column ? (row[column] ?? "").trim() : "";
  };

  // Se procesa de a tandas: en serie sería lentísimo contra una base remota.
  const CHUNK = 15;
  for (let start = 0; start < rows.length; start += CHUNK) {
    const chunk = rows.slice(start, start + CHUNK);

    const results = await Promise.all(
      chunk.map(async (row, offset): Promise<RowResult> => {
        const line = start + offset + 2; // +2: fila 1 son los encabezados
        const dni = normalizeDni(get(row, "dni"));
        const firstName = get(row, "firstName");
        const lastName = get(row, "lastName");

        if (!dni || dni.length < 6)
          return { issue: { row: line, dni: get(row, "dni"), detail: "DNI vacío o demasiado corto." } };
        if (!firstName || !lastName)
          return { issue: { row: line, dni, detail: "Falta el nombre o el apellido." } };
        if (seen.has(dni))
          return { issue: { row: line, dni, detail: "DNI repetido dentro del archivo." } };
        seen.add(dni);

        const data = {
          dni,
          firstName,
          lastName,
          email: get(row, "email") || null,
          phone: get(row, "phone") || null,
          birthDate: parseDate(get(row, "birthDate")),
          address: get(row, "address") || null,
          emergencyName: get(row, "emergencyName") || null,
          emergencyPhone: get(row, "emergencyPhone") || null,
          medicalNotes: get(row, "medicalNotes") || null,
          notes: get(row, "notes") || null,
        };

        const joinedAt = parseDate(get(row, "joinedAt"));
        const alreadyId = existingByDni.get(dni);

        let memberId: string;
        let action: "created" | "updated" | "skipped";

        if (alreadyId) {
          if (onDuplicate === "skip") return { action: "skipped" as const };
          await prisma.member.update({ where: { id: alreadyId }, data });
          memberId = alreadyId;
          action = "updated";
        } else {
          const member = await prisma.member.create({
            data: {
              ...data,
              gymId: gym.id,
              createdById: user.id,
              ...(joinedAt ? { joinedAt } : {}),
            },
          });
          memberId = member.id;
          action = "created";
        }

        // Cuota vigente que traía el gimnasio en su planilla.
        const endRaw = get(row, "endDate");
        if (!endRaw) return { action };

        const endDate = parseDate(endRaw);
        if (!endDate)
          return { action, issue: { row: line, dni, detail: `Socio importado, pero no entendimos la fecha de vencimiento "${endRaw}".` } };

        const planRaw = get(row, "planName").trim().toLowerCase();
        const plan = (planRaw ? planByName.get(planRaw) : null) ?? defaultPlan;
        if (!plan)
          return { action, issue: { row: line, dni, detail: `Socio importado sin cuota: el plan "${get(row, "planName") || "(vacío)"}" no existe. Elegí un plan por defecto.` } };

        const disciplineRaw = get(row, "disciplineName").trim().toLowerCase();
        const discipline = disciplineRaw ? disciplineByName.get(disciplineRaw) : null;
        if (plan.kind === "SINGLE_DISCIPLINE" && !discipline)
          return {
            action,
            issue: {
              row: line,
              dni,
              detail: `Socio importado sin cuota: el plan "${plan.name}" requiere una disciplina y "${get(row, "disciplineName") || "(vacía)"}" no coincide con ninguna cargada.`,
            },
          };

        if (plan.kind === "MULTI_DISCIPLINE")
          return {
            action,
            issue: {
              row: line,
              dni,
              detail: `Socio importado sin cuota: "${plan.name}" es de varias modalidades y la planilla trae una sola. Cargale la cuota desde su ficha.`,
            },
          };

        const hasMembership = await prisma.membership.count({
          where: { memberId, endDate },
        });
        if (hasMembership > 0) return { action };

        await prisma.membership.create({
          data: {
            gymId: gym.id,
            memberId,
            planId: plan.id,
            disciplineId: plan.kind === "SINGLE_DISCIPLINE" ? discipline!.id : null,
            startDate: plan.durationMonths
              ? addMonths(endDate, -plan.durationMonths)
              : addDays(endDate, -plan.durationDays),
            endDate,
            price: plan.price,
            // No se sabe si se cobró: no lleva deuda (ver Membership.trackBalance).
            trackBalance: false,
            status: "ACTIVE",
            notes: "Importado desde planilla",
          },
        });

        return { action, membership: true };
      }),
    );

    for (const r of results) {
      if (!r) continue;
      if (r.issue) issues.push(r.issue);
      if (r.action === "created") created++;
      if (r.action === "updated") updated++;
      if (r.action === "skipped") skipped++;
      if (r.membership) memberships++;
    }
  }

  revalidatePath("/admin/socios");
  revalidatePath("/admin");

  return {
    ok: true,
    created,
    updated,
    skipped,
    memberships,
    issues: issues.slice(0, 100),
  };
}
