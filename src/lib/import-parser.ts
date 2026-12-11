import "server-only";

import ExcelJS from "exceljs";
import Papa from "papaparse";

export type { ImportField, Mapping } from "./import-fields";
import type { ImportField, Mapping } from "./import-fields";
import { IMPORT_FIELDS } from "./import-fields";

export type ParsedSheet = {
  headers: string[];
  rows: Record<string, string>[];
};

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Lee un CSV o un XLSX y devuelve encabezados + filas como texto. */
export async function parseSheet(file: File): Promise<ParsedSheet> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".xlsx") || name.endsWith(".xlsm")) {
    return parseExcel(await file.arrayBuffer());
  }
  return parseCsv(await file.text());
}

function parseCsv(text: string): ParsedSheet {
  // El BOM que agrega Excel al exportar rompe el primer encabezado.
  const clean = text.replace(/^﻿/, "");
  const result = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: "greedy",
    delimiter: "", // autodetecta coma o punto y coma (Excel en español usa ;)
    transformHeader: (h) => h.trim(),
  });

  const headers = (result.meta.fields ?? []).filter(Boolean);
  const rows = result.data.map((r) => {
    const out: Record<string, string> = {};
    for (const h of headers) out[h] = String(r[h] ?? "").trim();
    return out;
  });

  return { headers, rows: rows.filter((r) => Object.values(r).some(Boolean)) };
}

async function parseExcel(buffer: ArrayBuffer): Promise<ParsedSheet> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const sheet = wb.worksheets[0];
  if (!sheet) return { headers: [], rows: [] };

  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, col) => {
    headers[col - 1] = String(cell.value ?? "").trim();
  });

  const rows: Record<string, string>[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const out: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (!h) return;
      const value = row.getCell(i + 1).value;
      out[h] = cellToText(value);
    });
    if (Object.values(out).some(Boolean)) rows.push(out);
  });

  return { headers: headers.filter(Boolean), rows };
}

function cellToText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("text" in value) return String(value.text ?? "").trim();
    if ("result" in value) return String(value.result ?? "").trim();
    if ("richText" in value)
      return value.richText.map((t) => t.text).join("").trim();
  }
  return String(value).trim();
}

/** Adivina qué columna del archivo corresponde a cada campo del sistema. */
export function suggestMapping(headers: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<string>();

  for (const field of IMPORT_FIELDS) {
    const match = headers.find((h) => {
      if (used.has(h)) return false;
      const n = normalize(h);
      return field.aliases.some((a) => n === a || n.startsWith(`${a} `) || n === `${a}s`);
    });
    if (match) {
      mapping[field.key] = match;
      used.add(match);
    }
  }

  return mapping;
}

/** Interpreta fechas en los formatos que aparecen en planillas reales. */
export function parseDate(raw: string): Date | null {
  const value = raw.trim();
  if (!value) return null;

  // ISO (lo que devuelve Excel para celdas con formato fecha)
  const iso = new Date(value);
  if (value.includes("T") && !Number.isNaN(iso.getTime())) return iso;

  // dd/mm/aaaa o dd-mm-aa
  const dmy = value.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const year = y.length === 2 ? Number(y) + (Number(y) > 50 ? 1900 : 2000) : Number(y);
    const date = new Date(year, Number(m) - 1, Number(d), 12);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  // aaaa-mm-dd
  const ymd = value.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return new Date(Number(y), Number(m) - 1, Number(d), 12);
  }

  return Number.isNaN(iso.getTime()) ? null : iso;
}
