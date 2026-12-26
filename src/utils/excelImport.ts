import * as XLSX from 'xlsx';
import {
  AppState,
  AttendanceCode,
  AttendanceMap,
  Categoria,
  DEFAULT_TARIFFS,
  Payment,
  PaymentConcept,
  PaymentMethod,
  Person,
  TariffsMap,
} from '../types';
import { normalizeAttendanceCode, normalizeCategoria } from '../data/seed';
import { generateId, normalizeText } from './format';

export interface ParsedYofridaWorkbook {
  fileName: string;
  sheetsFound: string[];
  tariffsSheetName?: string;
  attendanceSheetName?: string;
  paymentsSheetName?: string;
  tariffsCount: number;
  tariffs: Partial<TariffsMap>;
  people: Person[];
  attendanceDates: string[];
  attendance: AttendanceMap;
  payments: Payment[];
  detectedMonthLabel?: string;
}

const MONTH_NAME_MAP: Record<string, number> = {
  enero: 1,
  ene: 1,
  febrero: 2,
  feb: 2,
  marzo: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  mayo: 5,
  may: 5,
  junio: 6,
  jun: 6,
  julio: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  septiembre: 9,
  setiembre: 9,
  sep: 9,
  set: 9,
  octubre: 10,
  oct: 10,
  noviembre: 11,
  nov: 11,
  diciembre: 12,
  dic: 12,
};

function parseMoney(raw: unknown): number {
  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return Math.round(raw);
  }
  const str = String(raw ?? '').trim();
  if (!str) return 0;
  // Remove currency symbols and spaces
  let cleaned = str.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return 0;
  // Handle Argentine format: 7.400 or 7.400,50
  if (cleaned.includes('.') && cleaned.includes(',')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes('.') && /^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function detectMonthFromSheetName(sheetName: string): { month: number; label: string } | null {
  const norm = normalizeText(sheetName);
  for (const [key, num] of Object.entries(MONTH_NAME_MAP)) {
    if (norm.includes(key)) {
      const cap =
        Object.keys(MONTH_NAME_MAP).find((k) => k.length > 3 && MONTH_NAME_MAP[k] === num) || key;
      return { month: num, label: cap.charAt(0).toUpperCase() + cap.slice(1) };
    }
  }
  return null;
}

function parseExcelDateToISO(raw: unknown, fallbackYear: number, fallbackMonth?: number): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${pad2(raw.getMonth() + 1)}-${pad2(raw.getDate())}`;
  }

  if (typeof raw === 'number') {
    // Distinguish Excel serial date (>= 20000) vs plain day-of-month (1..31)
    if (raw >= 20000) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
      }
    } else if (raw >= 1 && raw <= 31 && fallbackMonth) {
      return `${fallbackYear}-${pad2(fallbackMonth)}-${pad2(Math.floor(raw))}`;
    }
    return null;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // ISO format YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyFull = str.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmyFull) {
    let year = Number(dmyFull[3]);
    if (year < 100) year += 2000;
    return `${year}-${pad2(Number(dmyFull[2]))}-${pad2(Number(dmyFull[1]))}`;
  }

  // DD/MM or DD-MM
  const dmShort = str.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (dmShort) {
    return `${fallbackYear}-${pad2(Number(dmShort[2]))}-${pad2(Number(dmShort[1]))}`;
  }

  // Formats like "2 dic", "Lun 02/12", "02 Dic"
  const dmWord = normalizeText(str).match(/(\d{1,2})\s*(?:de\s*)?([a-z]{3,10})/);
  if (dmWord && MONTH_NAME_MAP[dmWord[2]]) {
    return `${fallbackYear}-${pad2(MONTH_NAME_MAP[dmWord[2]])}-${pad2(Number(dmWord[1]))}`;
  }

  const dayOnly = str.match(/^(?:[a-záéíóúñ]{1,3}\.?\s*)?(\d{1,2})$/i);
  if (dayOnly && fallbackMonth) {
    const day = Number(dayOnly[1]);
    if (day >= 1 && day <= 31) {
      return `${fallbackYear}-${pad2(fallbackMonth)}-${pad2(day)}`;
    }
  }

  return null;
}

function personKey(name: string, course: string): string {
  return `${normalizeText(name)}__${normalizeText(course)}`;
}

function findSheet(sheetNames: string[], matcher: (norm: string) => boolean): string | undefined {
  return sheetNames.find((s) => matcher(normalizeText(s)));
}

export async function parseYofridaExcelFile(file: File): Promise<ParsedYofridaWorkbook> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetNames = wb.SheetNames;

  const tariffsSheetName = findSheet(sheetNames, (n) => n.includes('tarifa') && n.includes('alumno'))
    || findSheet(sheetNames, (n) => n.includes('tarifa') || n.includes('alumno') || n.includes('padron'));

  const attendanceSheetName =
    findSheet(sheetNames, (n) => n.includes('registro') && n.includes('diario')) ||
    findSheet(sheetNames, (n) => n.includes('registro') || n.includes('asistencia'));

  const paymentsSheetName =
    findSheet(sheetNames, (n) => n.includes('cobro') && n.includes('pago')) ||
    findSheet(sheetNames, (n) => n.includes('cobro') || n.includes('pago'));

  const fallbackYear = new Date().getFullYear();
  const detectedMonthInfo = attendanceSheetName
    ? detectMonthFromSheetName(attendanceSheetName)
    : null;

  const tariffs: Partial<TariffsMap> = {};
  let tariffsCount = 0;
  const people: Person[] = [];
  const peopleByKey = new Map<string, Person>();
  const peopleByName = new Map<string, Person>();

  const registerPerson = (catRaw: unknown, courseRaw: unknown, nameRaw: unknown): Person | null => {
    const name = String(nameRaw ?? '').trim();
    if (!name) return null;
    if (/^(nombre|alumno|total|subtotal|categor)/i.test(name)) return null;
    const category = normalizeCategoria(catRaw);
    const course = String(courseRaw ?? '').trim() || (category === 'Personal' ? 'Personal' : 'General');
    const key = personKey(name, course);
    const existing = peopleByKey.get(key) || peopleByName.get(normalizeText(name));
    if (existing) return existing;

    const person: Person = {
      id: generateId('p'),
      category,
      course,
      name,
    };
    people.push(person);
    peopleByKey.set(key, person);
    peopleByName.set(normalizeText(name), person);
    return person;
  };

  // 1. Parse sheet "Tarifas y Alumnos"
  if (tariffsSheetName) {
    const ws = wb.Sheets[tariffsSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: true,
    });

    // Tarifas Oficiales: filas 4 a 7 (indices 3..6), columnas A:E
    for (let r = 3; r <= 6; r++) {
      const row = matrix[r];
      if (!row || !String(row[0] ?? '').trim()) continue;
      const rawCat = String(row[0]).trim();
      if (/categor/i.test(rawCat)) continue;
      const cat: Categoria = normalizeCategoria(rawCat);
      tariffs[cat] = {
        ticketCash: parseMoney(row[1]),
        ticketTransfer: parseMoney(row[2]),
        passCash: parseMoney(row[3]),
        passTransfer: parseMoney(row[4]),
      };
      tariffsCount += 1;
    }

    // Padrón completo: desde fila 11 en adelante (index 10+), columnas A:C
    for (let r = 10; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row) continue;
      const catVal = row[0];
      const courseVal = row[1];
      const nameVal = row[2];
      if (!String(nameVal ?? '').trim()) continue;
      registerPerson(catVal, courseVal, nameVal);
    }
  }

  // 2. Parse sheet "Registro Diario ..."
  const attendance: AttendanceMap = {};
  const datesSet = new Set<string>();

  if (attendanceSheetName) {
    const ws = wb.Sheets[attendanceSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: true,
    });

    // Encabezados de fecha desde fila 4 (index 3), columna D (index 3) en adelante
    const headerRow = matrix[3] || [];
    const colDates: { colIdx: number; dateISO: string }[] = [];

    for (let c = 3; c < headerRow.length; c++) {
      const rawHeader = headerRow[c];
      const rawStr = normalizeText(String(rawHeader ?? ''));
      if (!rawStr) continue;
      // Stop when reaching summary columns like "total", "consumidas", "dias", etc.
      if (rawStr.includes('total') || rawStr.includes('consum') || rawStr.includes('resumen') || rawStr.includes('observ')) {
        break;
      }
      const dateISO = parseExcelDateToISO(
        rawHeader,
        fallbackYear,
        detectedMonthInfo?.month
      );
      if (dateISO) {
        colDates.push({ colIdx: c, dateISO });
      }
    }

    // Marks per person from row 5 onward (index 4+)
    for (let r = 4; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row) continue;
      const nameVal = String(row[2] ?? '').trim();
      if (!nameVal) continue;
      if (/^(total|subtotal|suma|nombre|alumno)/i.test(nameVal)) continue;

      const person = registerPerson(row[0], row[1], nameVal);
      if (!person) continue;

      for (const { colIdx, dateISO } of colDates) {
        const rawMark = row[colIdx];
        const code: AttendanceCode | null = normalizeAttendanceCode(rawMark);
        if (!code || code === '-') continue;
        if (!attendance[dateISO]) attendance[dateISO] = {};
        attendance[dateISO][person.id] = code;
        datesSet.add(dateISO);
      }
    }
  }

  // 3. Parse sheet "Cobros y Pagos"
  const payments: Payment[] = [];

  if (paymentsSheetName) {
    const ws = wb.Sheets[paymentsSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: true,
    });

    // Desde fila 5 en adelante (index 4+):
    // A: Fecha | B: Categoría | C: Curso / Sala / Rol | D: Nombre | E: Concepto | F: Cant. Viandas | G: Medio de Pago | H: Importe Cobrado
    for (let r = 4; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row) continue;
      const rawDate = row[0];
      const rawName = String(row[3] ?? '').trim();
      if (!rawDate && !rawName) continue;
      if (/^(fecha|total|subtotal)/i.test(String(rawDate ?? '').trim())) continue;
      if (!rawName) continue;

      const dateISO =
        parseExcelDateToISO(rawDate, fallbackYear, detectedMonthInfo?.month) ||
        new Date().toISOString().slice(0, 10);

      const person = registerPerson(row[1], row[2], rawName);
      if (!person) continue;

      const rawConcept = normalizeText(String(row[4] ?? ''));
      const concept: PaymentConcept = rawConcept.includes('pase')
        ? 'Pase Mensual'
        : 'Ticket Diario';

      const rawQty = Number(String(row[5] ?? '').replace(',', '.'));
      const quantity = Number.isFinite(rawQty) && rawQty > 0 ? Math.round(rawQty) : 1;

      const rawMethod = normalizeText(String(row[6] ?? ''));
      const method: PaymentMethod = rawMethod.includes('transf')
        ? 'Transferencia'
        : 'Efectivo';

      let amount = parseMoney(row[7]);
      if (amount <= 0) {
        const catTariff = tariffs[person.category] || DEFAULT_TARIFFS[person.category];
        const unit =
          concept === 'Pase Mensual'
            ? method === 'Efectivo'
              ? catTariff.passCash
              : catTariff.passTransfer
            : method === 'Efectivo'
            ? catTariff.ticketCash
            : catTariff.ticketTransfer;
        amount = unit * quantity;
      }

      payments.push({
        id: generateId('pay'),
        date: dateISO,
        personId: person.id,
        category: person.category,
        course: person.course,
        personName: person.name,
        concept,
        quantity,
        method,
        amount,
      });
    }
  }

  // Fallback if workbook is a simple 1-sheet table of students (no matching Yofrida sheet names)
  if (!tariffsSheetName && !attendanceSheetName && !paymentsSheetName && sheetNames.length > 0) {
    const ws = wb.Sheets[sheetNames[0]];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: true,
    });
    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row) continue;
      if (row.length >= 3) {
        registerPerson(row[0], row[1], row[2]);
      } else if (row[0]) {
        registerPerson('Primaria', 'General', row[0]);
      }
    }
  }

  if (tariffsCount === 0 && people.length === 0 && datesSet.size === 0 && payments.length === 0) {
    throw new Error(
      'No se encontraron datos válidos en el Excel. Verificá que contenga las hojas "Tarifas y Alumnos", "Registro Diario..." o "Cobros y Pagos".'
    );
  }

  return {
    fileName: file.name,
    sheetsFound: sheetNames,
    tariffsSheetName,
    attendanceSheetName,
    paymentsSheetName,
    tariffsCount,
    tariffs,
    people,
    attendanceDates: Array.from(datesSet).sort((a, b) => a.localeCompare(b)),
    attendance,
    payments,
    detectedMonthLabel: detectedMonthInfo?.label,
  };
}

export function applyExcelImport(
  currentState: AppState,
  parsed: ParsedYofridaWorkbook,
  mode: 'replace' | 'merge'
): AppState {
  const nextTariffs: TariffsMap = {
    Jardín: { ...currentState.tariffs['Jardín'], ...(parsed.tariffs['Jardín'] || {}) },
    Primaria: { ...currentState.tariffs['Primaria'], ...(parsed.tariffs['Primaria'] || {}) },
    Secundaria: { ...currentState.tariffs['Secundaria'], ...(parsed.tariffs['Secundaria'] || {}) },
    Personal: { ...currentState.tariffs['Personal'], ...(parsed.tariffs['Personal'] || {}) },
  };

  if (mode === 'replace') {
    return {
      ...currentState,
      version: 2,
      monthLabel: parsed.detectedMonthLabel || currentState.monthLabel,
      tariffs: parsed.tariffsCount > 0 ? nextTariffs : currentState.tariffs,
      people: parsed.people.length > 0 ? parsed.people : currentState.people,
      attendance: parsed.attendanceDates.length > 0 ? parsed.attendance : {},
      payments: parsed.payments,
      debtMethodByPerson: {},
    };
  }

  // MERGE mode: preserve existing data and map imported people to existing IDs when matching name+course
  const mergedPeople: Person[] = [...currentState.people];
  const existingByKey = new Map<string, Person>();
  const existingByName = new Map<string, Person>();
  for (const p of mergedPeople) {
    existingByKey.set(personKey(p.name, p.course), p);
    existingByName.set(normalizeText(p.name), p);
  }

  const idMap = new Map<string, string>();
  for (const imp of parsed.people) {
    const match =
      existingByKey.get(personKey(imp.name, imp.course)) ||
      existingByName.get(normalizeText(imp.name));
    if (match) {
      idMap.set(imp.id, match.id);
    } else {
      mergedPeople.push(imp);
      existingByKey.set(personKey(imp.name, imp.course), imp);
      existingByName.set(normalizeText(imp.name), imp);
      idMap.set(imp.id, imp.id);
    }
  }

  const mergedAttendance: AttendanceMap = { ...currentState.attendance };
  for (const [dateISO, dayMap] of Object.entries(parsed.attendance)) {
    const nextDay = { ...(mergedAttendance[dateISO] || {}) };
    for (const [impPid, code] of Object.entries(dayMap)) {
      const targetId = idMap.get(impPid) || impPid;
      nextDay[targetId] = code;
    }
    mergedAttendance[dateISO] = nextDay;
  }

  const existingPayFingerprints = new Set(
    currentState.payments.map(
      (p) => `${p.date}|${normalizeText(p.personName)}|${p.concept}|${p.quantity}|${p.method}|${p.amount}`
    )
  );

  const mergedPayments: Payment[] = [...currentState.payments];
  for (const pay of parsed.payments) {
    const targetPersonId = idMap.get(pay.personId) || pay.personId;
    const fp = `${pay.date}|${normalizeText(pay.personName)}|${pay.concept}|${pay.quantity}|${pay.method}|${pay.amount}`;
    if (!existingPayFingerprints.has(fp)) {
      existingPayFingerprints.add(fp);
      mergedPayments.push({
        ...pay,
        personId: targetPersonId,
      });
    }
  }

  return {
    ...currentState,
    version: 2,
    monthLabel: parsed.detectedMonthLabel || currentState.monthLabel,
    tariffs: parsed.tariffsCount > 0 ? nextTariffs : currentState.tariffs,
    people: mergedPeople,
    attendance: mergedAttendance,
    payments: mergedPayments,
  };
}

export function downloadYofridaExcelTemplate(state: AppState): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Tarifas y Alumnos matching exact rows/columns
  const tRows: unknown[][] = [
    ['YOFRIDA — ESCUELA NUEVA: TARIFAS Y ALUMNOS'],
    [],
    ['Categoría', 'Ticket Efectivo', 'Ticket Transferencia', 'Pase Mensual Efectivo', 'Pase Mensual Transferencia'],
    ['Jardín', state.tariffs['Jardín'].ticketCash, state.tariffs['Jardín'].ticketTransfer, state.tariffs['Jardín'].passCash, state.tariffs['Jardín'].passTransfer],
    ['Primaria', state.tariffs['Primaria'].ticketCash, state.tariffs['Primaria'].ticketTransfer, state.tariffs['Primaria'].passCash, state.tariffs['Primaria'].passTransfer],
    ['Secundaria', state.tariffs['Secundaria'].ticketCash, state.tariffs['Secundaria'].ticketTransfer, state.tariffs['Secundaria'].passCash, state.tariffs['Secundaria'].passTransfer],
    ['Personal', state.tariffs['Personal'].ticketCash, state.tariffs['Personal'].ticketTransfer, state.tariffs['Personal'].passCash, state.tariffs['Personal'].passTransfer],
    [],
    ['PADRÓN DE ALUMNOS Y PERSONAL'],
    ['Categoría', 'Curso / Sala / Rol', 'Nombre'],
    ...state.people.map((p) => [p.category, p.course, p.name]),
  ];
  const wsTariffs = XLSX.utils.aoa_to_sheet(tRows);
  XLSX.utils.book_append_sheet(wb, wsTariffs, 'Tarifas y Alumnos');

  // Sheet 2: Registro Diario
  const dates = Array.from(new Set(Object.keys(state.attendance))).sort();
  const regRows: unknown[][] = [
    ['REGISTRO DIARIO DE COMEDOR Y VIANDAS'],
    [],
    [],
    ['Categoría', 'Curso / Sala / Rol', 'Nombre', ...dates],
    ...state.people.map((p) => [
      p.category,
      p.course,
      p.name,
      ...dates.map((d) => state.attendance[d]?.[p.id] || '-'),
    ]),
  ];
  const wsReg = XLSX.utils.aoa_to_sheet(regRows);
  XLSX.utils.book_append_sheet(wb, wsReg, 'Registro Diario Diciembre');

  // Sheet 3: Cobros y Pagos
  const payRows: unknown[][] = [
    ['COBROS Y PAGOS'],
    [],
    [],
    ['Fecha', 'Categoría', 'Curso / Sala / Rol', 'Nombre', 'Concepto', 'Cant. Viandas', 'Medio de Pago', 'Importe Cobrado'],
    ...state.payments.map((pay) => [
      pay.date,
      pay.category,
      pay.course,
      pay.personName,
      pay.concept,
      pay.quantity,
      pay.method,
      pay.amount,
    ]),
  ];
  const wsPay = XLSX.utils.aoa_to_sheet(payRows);
  XLSX.utils.book_append_sheet(wb, wsPay, 'Cobros y Pagos');

  XLSX.writeFile(wb, 'Control de Comedor y Viandas - Yofrida.xlsx');
}
