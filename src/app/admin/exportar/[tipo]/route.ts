import ExcelJS from "exceljs";

import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { PAYMENT_METHOD_LABEL } from "@/lib/expenses";
import { getGym } from "@/lib/gym";
import { INSURANCE_LABEL, INSURANCE_NAME, insuranceState } from "@/lib/insurance";
import { memberStatus, overdueDays, STATUS_LABEL } from "@/lib/membership";
import { membershipLabel } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import { debtByMember } from "@/lib/queries";
import { REFERRAL_LABEL } from "@/lib/referral";
import { parsePeriod, periodOf, toDateInput } from "@/lib/utils";

type Column = { header: string; key: string; width?: number; money?: boolean; date?: boolean };

const CHECKIN_LABEL: Record<string, string> = {
  QR_KIOSK: "QR",
  DNI_KIOSK: "DNI",
  FRONT_DESK: "Recepción",
};

/** Rango desde/hasta de la URL (YYYY-MM-DD); por defecto, el mes en curso. */
function range(url: URL) {
  const now = new Date();
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const start = from ? new Date(`${from}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
  const end = to ? new Date(`${to}T23:59:59.999`) : now;
  return { start, end };
}

/** Las fechas van a Excel como fecha local, sin hora, para que filtren bien. */
const day = (d: Date | null | undefined) => (d ? new Date(`${toDateInput(d)}T00:00:00Z`) : null);

async function sheetFor(tipo: string, url: URL, gymId: string) {
  switch (tipo) {
    case "socios": {
      const debtors = await debtByMember(gymId);
      const members = await prisma.member.findMany({
        where: { gymId },
        include: {
          memberships: {
            orderBy: { endDate: "desc" },
            take: 1,
            include: { plan: true, discipline: true, disciplines: { select: { name: true } } },
          },
          insurances: { orderBy: { endDate: "desc" }, take: 1 },
          referredByMember: { select: { firstName: true, lastName: true } },
          referredByUser: { select: { name: true } },
        },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      });
      const columns: Column[] = [
        { header: "Apellido", key: "lastName", width: 18 },
        { header: "Nombre", key: "firstName", width: 18 },
        { header: "DNI", key: "dni", width: 12 },
        { header: "Email", key: "email", width: 26 },
        { header: "Teléfono", key: "phone", width: 16 },
        { header: "Nacimiento", key: "birthDate", date: true, width: 12 },
        { header: "Domicilio", key: "address", width: 26 },
        { header: "Estado", key: "status", width: 12 },
        { header: "Días de atraso", key: "overdue", width: 14 },
        { header: "Debe", key: "debt", money: true, width: 12 },
        { header: "Plan", key: "plan", width: 30 },
        { header: "Vence", key: "endDate", date: true, width: 12 },
        { header: INSURANCE_NAME, key: "insurance", width: 14 },
        { header: "Seguro pagado", key: "insurancePaid", date: true, width: 14 },
        { header: "Seguro vence", key: "insuranceEnd", date: true, width: 13 },
        { header: "Alta", key: "joinedAt", date: true, width: 12 },
        { header: "Cómo llegó", key: "referral", width: 28 },
        { header: "Recomendado por", key: "referredBy", width: 22 },
        { header: "Tutor", key: "guardian", width: 22 },
        { header: "Tel. tutor", key: "guardianPhone", width: 16 },
        { header: "Emergencia", key: "emergency", width: 22 },
        { header: "Salud", key: "medicalNotes", width: 30 },
        { header: "Observaciones", key: "notes", width: 30 },
      ];
      const rows = members.map((m) => {
        const current = m.memberships[0] ?? null;
        const owed = debtors.get(m.id);
        const debt = owed?.total ?? 0;
        const status = memberStatus(m, current, debt);
        return {
          ...m,
          birthDate: day(m.birthDate),
          joinedAt: day(m.joinedAt),
          status: STATUS_LABEL[status],
          overdue: status === "INACTIVE" ? overdueDays(current, owed?.since) : null,
          debt,
          plan: membershipLabel(current) ?? "",
          endDate: day(current?.endDate),
          insurance: INSURANCE_LABEL[insuranceState(m.insurances[0])],
          insurancePaid: day(m.insurances[0]?.paidAt),
          insuranceEnd: day(m.insurances[0]?.endDate),
          referral: m.referralSource
            ? [REFERRAL_LABEL[m.referralSource], m.referralDetail].filter(Boolean).join(" · ")
            : "",
          referredBy: m.referredByMember
            ? `${m.referredByMember.firstName} ${m.referredByMember.lastName}`
            : (m.referredByUser?.name ?? ""),
          guardian: [m.guardianName, m.guardianRelationship].filter(Boolean).join(" · "),
          emergency: [m.emergencyName, m.emergencyPhone].filter(Boolean).join(" · "),
        };
      });
      return { name: "Alumnos", file: "alumnos", columns, rows };
    }

    case "pagos": {
      const { start, end } = range(url);
      const payments = await prisma.payment.findMany({
        where: { gymId, paidAt: { gte: start, lte: end } },
        include: { member: true, membership: { include: { plan: true } }, createdBy: true },
        orderBy: { paidAt: "asc" },
      });
      const columns: Column[] = [
        { header: "Fecha", key: "paidAt", date: true, width: 12 },
        { header: "Alumno", key: "member", width: 26 },
        { header: "DNI", key: "dni", width: 12 },
        { header: "Concepto", key: "concept", width: 30 },
        { header: "Plan", key: "plan", width: 20 },
        { header: "Medio", key: "method", width: 16 },
        { header: "Importe", key: "amount", money: true, width: 14 },
        { header: "Registró", key: "createdBy", width: 18 },
      ];
      const rows = payments.map((p) => ({
        paidAt: day(p.paidAt),
        member: p.member ? `${p.member.lastName}, ${p.member.firstName}` : "Venta de mostrador",
        dni: p.member?.dni ?? "",
        concept: p.concept ?? "",
        plan: p.membership?.plan.name ?? "",
        method: PAYMENT_METHOD_LABEL[p.method],
        amount: Number(p.amount),
        createdBy: p.createdBy?.name ?? "",
      }));
      return { name: "Pagos", file: `pagos-${toDateInput(start)}-a-${toDateInput(end)}`, columns, rows };
    }

    case "gastos": {
      const period = url.searchParams.get("mes") ?? periodOf(new Date());
      const r = parsePeriod(period);
      if (!r) return null;
      const expenses = await prisma.expense.findMany({
        where: { gymId, date: { gte: r.start, lt: r.end } },
        include: { category: true, receipt: { select: { filename: true } } },
        orderBy: { date: "asc" },
      });
      const columns: Column[] = [
        { header: "Fecha", key: "date", date: true, width: 12 },
        { header: "Descripción", key: "description", width: 30 },
        { header: "Categoría", key: "category", width: 20 },
        { header: "Importe", key: "amount", money: true, width: 14 },
        { header: "Estado", key: "status", width: 11 },
        { header: "Vencimiento", key: "dueDate", date: true, width: 12 },
        { header: "Pagado el", key: "paidAt", date: true, width: 12 },
        { header: "Medio", key: "method", width: 16 },
        { header: "Recurrente", key: "recurring", width: 11 },
        { header: "Comprobante", key: "receipt", width: 20 },
        { header: "Observaciones", key: "notes", width: 30 },
      ];
      const rows = expenses.map((e) => ({
        ...e,
        date: day(e.date),
        dueDate: day(e.dueDate),
        paidAt: day(e.paidAt),
        category: e.category.name,
        amount: Number(e.amount),
        status: e.status === "PAID" ? "Pagado" : "Pendiente",
        method: e.method ? PAYMENT_METHOD_LABEL[e.method] : "",
        recurring: e.recurringId ? "Sí" : "",
        receipt: e.receipt?.filename ?? "",
      }));
      return { name: "Gastos", file: `gastos-${period}`, columns, rows };
    }

    case "asistencias": {
      const { start, end } = range(url);
      const attendances = await prisma.attendance.findMany({
        where: { gymId, checkedInAt: { gte: start, lte: end } },
        include: { member: true, discipline: true, session: { include: { gymClass: true } } },
        orderBy: { checkedInAt: "asc" },
      });
      const columns: Column[] = [
        { header: "Fecha", key: "date", date: true, width: 12 },
        { header: "Hora", key: "time", width: 8 },
        { header: "Alumno", key: "member", width: 26 },
        { header: "DNI", key: "dni", width: 12 },
        { header: "Disciplina / plan", key: "discipline", width: 28 },
        { header: "Clase", key: "className", width: 20 },
        { header: "Registro", key: "method", width: 11 },
      ];
      const timeFmt = new Intl.DateTimeFormat("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      const rows = attendances.map((a) => ({
        date: day(a.checkedInAt),
        time: timeFmt.format(a.checkedInAt),
        member: `${a.member.lastName}, ${a.member.firstName}`,
        dni: a.member.dni,
        discipline: a.discipline?.name ?? a.planName ?? "",
        className: a.session?.gymClass.name ?? "",
        method: CHECKIN_LABEL[a.method] ?? a.method,
      }));
      return {
        name: "Asistencias",
        file: `asistencias-${toDateInput(start)}-a-${toDateInput(end)}`,
        columns,
        rows,
      };
    }
  }
  return null;
}

/**
 * Exporta a Excel: /admin/exportar/socios, /pagos?from=&to=,
 * /gastos?mes=AAAA-MM, /asistencias?from=&to=.
 */
export async function GET(req: Request, { params }: { params: Promise<{ tipo: string }> }) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const { tipo } = await params;

  const sheet = await sheetFor(tipo, new URL(req.url), gym.id);
  if (!sheet) return new Response("Exportación no encontrada", { status: 404 });

  const book = new ExcelJS.Workbook();
  book.creator = gym.name;
  const ws = book.addWorksheet(sheet.name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = sheet.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 16 }));
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };

  for (const row of sheet.rows) {
    ws.addRow(
      Object.fromEntries(
        sheet.columns.map((c) => [c.key, (row as Record<string, unknown>)[c.key] ?? ""]),
      ),
    );
  }
  sheet.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.money) col.numFmt = '"$" #,##0.00';
    if (c.date) col.numFmt = "dd/mm/yyyy";
  });

  // Total al pie para las planillas de dinero.
  const moneyCol = sheet.columns.findIndex((c) => c.money);
  if (moneyCol >= 0 && sheet.rows.length) {
    const letter = ws.getColumn(moneyCol + 1).letter;
    const total = ws.addRow([]);
    if (moneyCol > 0) total.getCell(moneyCol).value = "Total";
    total.getCell(moneyCol + 1).value = { formula: `SUM(${letter}2:${letter}${sheet.rows.length + 1})` };
    total.font = { bold: true };
  }

  const buffer = await book.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${sheet.file}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
