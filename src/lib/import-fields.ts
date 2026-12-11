/**
 * Campos del socio que el importador sabe cargar, con los nombres de columna
 * que suelen aparecer en las planillas de los gimnasios.
 *
 * Vive aparte de `import-parser` porque la pantalla del importador (cliente)
 * necesita esta lista, y el parser es solo de servidor.
 */
export const IMPORT_FIELDS = [
  { key: "dni", label: "DNI", required: true, aliases: ["dni", "documento", "doc", "nro documento", "numero de documento", "cedula"] },
  { key: "firstName", label: "Nombre", required: true, aliases: ["nombre", "nombres", "first name"] },
  { key: "lastName", label: "Apellido", required: true, aliases: ["apellido", "apellidos", "last name"] },
  { key: "email", label: "Email", required: false, aliases: ["email", "e-mail", "mail", "correo"] },
  { key: "phone", label: "Teléfono", required: false, aliases: ["telefono", "teléfono", "tel", "celular", "cel", "movil", "whatsapp"] },
  { key: "birthDate", label: "Fecha de nacimiento", required: false, aliases: ["nacimiento", "fecha de nacimiento", "fec nac", "fechanacimiento", "cumpleanos", "cumpleaños"] },
  { key: "address", label: "Domicilio", required: false, aliases: ["domicilio", "direccion", "dirección", "address"] },
  { key: "emergencyName", label: "Contacto de emergencia", required: false, aliases: ["emergencia", "contacto emergencia", "contacto de emergencia"] },
  { key: "emergencyPhone", label: "Teléfono de emergencia", required: false, aliases: ["telefono emergencia", "tel emergencia", "teléfono de emergencia"] },
  { key: "medicalNotes", label: "Observaciones médicas", required: false, aliases: ["observaciones medicas", "salud", "lesiones", "apto fisico", "apto físico"] },
  { key: "notes", label: "Notas", required: false, aliases: ["notas", "observaciones", "comentarios"] },
  { key: "joinedAt", label: "Socio desde", required: false, aliases: ["alta", "fecha de alta", "socio desde", "ingreso", "fecha ingreso"] },
  { key: "planName", label: "Plan actual", required: false, aliases: ["plan", "membresia", "membresía", "abono", "cuota"] },
  { key: "disciplineName", label: "Disciplina", required: false, aliases: ["disciplina", "deporte", "arte marcial"] },
  { key: "endDate", label: "Vencimiento de la cuota", required: false, aliases: ["vencimiento", "vence", "fecha de vencimiento", "hasta", "fin"] },
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number]["key"];
export type Mapping = Partial<Record<ImportField, string>>;

