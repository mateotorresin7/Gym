"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";

import {
  analyzeImportAction,
  runImportAction,
  type AnalysisState,
  type ImportState,
} from "@/lib/actions/import";
import { IMPORT_FIELDS } from "@/lib/import-fields";
import { SubmitButton } from "./submit-button";
import {
  Alert,
  Button,
  Card,
  CardHeader,
  Field,
  Select,
  Table,
  Td,
  Th,
} from "./ui";

type Plan = { id: string; name: string };

export function MemberImporter({ plans }: { plans: Plan[] }) {
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const [analysis, analyze] = useActionState<AnalysisState, FormData>(
    analyzeImportAction,
    {},
  );
  const [result, runImport] = useActionState<ImportState, FormData>(
    runImportAction,
    {},
  );

  // El archivo vive en el navegador entre los dos pasos: se vuelve a adjuntar
  // al confirmar, sin pedirle al usuario que lo elija de nuevo.
  const withFile = (form: FormData) => {
    if (file) form.set("file", file);
    return form;
  };

  if (result.ok) {
    return <ImportSummary result={result} />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="1 · Elegí el archivo"
          description="Un .csv o .xlsx con una fila por alumno y los títulos de las columnas en la primera fila."
        />
        <form action={analyze} className="space-y-4 p-5">
          <input
            ref={fileInput}
            type="file"
            name="file"
            accept=".csv,.xlsx,.xlsm,text/csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-ink-300 file:mr-3 file:rounded-lg file:border-0 file:bg-ink-800 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-ink-700"
          />

          {analysis.error && <Alert tone="error">{analysis.error}</Alert>}

          <div className="flex items-center gap-3">
            <SubmitButton disabled={!file} pendingLabel="Leyendo…">
              Leer archivo
            </SubmitButton>
            <a
              href="/plantilla-socios.csv"
              download
              className="text-sm text-ink-400 underline-offset-4 hover:text-white hover:underline"
            >
              Descargar planilla de ejemplo
            </a>
          </div>
        </form>
      </Card>

      {analysis.ok && analysis.headers && (
        <form action={(form) => runImport(withFile(form))} className="space-y-6">
          <Card>
            <CardHeader
              title="2 · Emparejá las columnas"
              description={`${analysis.totalRows} filas leídas de "${analysis.fileName}". Marcamos lo que reconocimos; revisá y corregí lo que haga falta.`}
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
              {IMPORT_FIELDS.map((f) => (
                <Field
                  key={f.key}
                  label={f.required ? `${f.label} *` : f.label}
                  hint={
                    f.key === "endDate"
                      ? "Con esto los alumnos entran con su cuota al día."
                      : undefined
                  }
                >
                  <Select
                    name={`map_${f.key}`}
                    defaultValue={analysis.mapping?.[f.key] ?? ""}
                    required={f.required}
                  >
                    <option value="">— ignorar —</option>
                    {analysis.headers!.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="3 · Cómo importar" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field
                label="Si el DNI ya existe"
                hint="Por defecto no toca a los alumnos que ya están cargados."
              >
                <Select name="onDuplicate" defaultValue="skip">
                  <option value="skip">Dejarlo como está</option>
                  <option value="update">Actualizar sus datos con los del archivo</option>
                </Select>
              </Field>
              <Field
                label="Plan por defecto"
                hint="Se usa para los alumnos que traen vencimiento pero cuyo plan no coincide con ninguno cargado."
              >
                <Select name="defaultPlanId" defaultValue="">
                  <option value="">Sin plan por defecto</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Card>

          {analysis.sample && analysis.sample.length > 0 && (
            <Card>
              <CardHeader title="Vista previa del archivo" description="Primeras filas, tal como vienen." />
              <Table>
                <thead>
                  <tr>
                    {analysis.headers!.map((h) => (
                      <Th key={h}>{h}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {analysis.sample.map((row, i) => (
                    <tr key={i}>
                      {analysis.headers!.map((h) => (
                        <Td key={h} className="whitespace-nowrap text-xs">
                          {row[h] || "—"}
                        </Td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}

          {result.error && <Alert tone="error">{result.error}</Alert>}

          <div className="flex items-center gap-3">
            <SubmitButton size="lg" pendingLabel="Importando…">
              Importar {analysis.totalRows} alumnos
            </SubmitButton>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setFile(null);
                if (fileInput.current) fileInput.current.value = "";
              }}
            >
              Empezar de nuevo
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function ImportSummary({ result }: { result: ImportState }) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Importación terminada" />
        <div className="grid gap-4 p-5 sm:grid-cols-4">
          <Stat label="Alumnos creados" value={result.created ?? 0} tone="text-emerald-400" />
          <Stat label="Actualizados" value={result.updated ?? 0} tone="text-sky-400" />
          <Stat label="Omitidos" value={result.skipped ?? 0} tone="text-ink-300" />
          <Stat label="Cuotas cargadas" value={result.memberships ?? 0} tone="text-brand-400" />
        </div>
        <div className="flex gap-2 border-t border-ink-800 p-5">
          <Link
            href="/admin/socios"
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-500"
          >
            Ver los alumnos
          </Link>
          <Link
            href="/admin/socios/importar"
            className="rounded-lg border border-ink-700 px-4 py-2 text-sm font-semibold text-ink-200 hover:text-white"
          >
            Importar otro archivo
          </Link>
        </div>
      </Card>

      {result.issues && result.issues.length > 0 && (
        <Card>
          <CardHeader
            title={`${result.issues.length} fila(s) con avisos`}
            description="El resto se importó bien. Revisá estas y corregilas a mano o en el archivo."
          />
          <Table>
            <thead>
              <tr>
                <Th>Fila</Th>
                <Th>DNI</Th>
                <Th>Qué pasó</Th>
              </tr>
            </thead>
            <tbody>
              {result.issues.map((issue, i) => (
                <tr key={i}>
                  <Td className="font-mono text-xs text-ink-400">{issue.row}</Td>
                  <Td className="font-mono text-xs text-ink-300">{issue.dni || "—"}</Td>
                  <Td className="text-ink-200">{issue.detail}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div>
      <p className="label mb-1">{label}</p>
      <p className={`text-3xl font-black ${tone}`}>{value}</p>
    </div>
  );
}
