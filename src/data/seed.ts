import {
  AppState,
  AttendanceCode,
  Categoria,
  DEFAULT_TARIFFS,
  Payment,
  Person,
  TariffsMap,
} from '../types';
import { getTodayISO, normalizeText } from '../utils/format';

export const STORAGE_KEY = 'yofrida_escuela_nueva_v3';

export function normalizeCategoria(raw: unknown): Categoria {
  const s = normalizeText(String(raw ?? ''));
  if (s.includes('jard') || s.includes('inic') || s.includes('sala') || s.includes('matern')) {
    return 'Jardín';
  }
  if (s.includes('sec') || s.includes('bach') || s.includes('poli')) {
    return 'Secundaria';
  }
  if (
    s.includes('pers') ||
    s.includes('doc') ||
    s.includes('prof') ||
    s.includes('maestr') ||
    s.includes('staff') ||
    s.includes('direct') ||
    s.includes('aux')
  ) {
    return 'Personal';
  }
  return 'Primaria';
}

export function normalizeAttendanceCode(raw: unknown): AttendanceCode | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s || s === '-' || s === '—' || s === '–') return '-';
  if (s === 'C' || s === 'T' || s === 'P') return 'C';
  if (s === 'L') return 'L';
  if (s === 'A') return 'A';
  if (s.startsWith('COM')) return 'C';
  if (s.startsWith('LLEV') || s.startsWith('LONCH')) return 'L';
  if (s.startsWith('AUS')) return 'A';
  return null;
}

/** Returns a completely clean initial state with zero sample students, attendance or payments */
export function buildSeedState(): AppState {
  const year = getTodayISO().slice(0, 4);
  return {
    version: 2,
    cycleLabel: `Ciclo ${year}`,
    tariffs: structuredClone(DEFAULT_TARIFFS),
    people: [],
    attendance: {},
    payments: [],
    debtMethodByPerson: {},
  };
}

/** Upgrades any v1 stored JSON backup gracefully to v2 schema */
export function migrateAppState(parsed: unknown): AppState {
  if (!parsed || typeof parsed !== 'object') {
    return buildSeedState();
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version === 2 && obj.tariffs && Array.isArray(obj.people) && obj.attendance && Array.isArray(obj.payments)) {
    const rawTariffs = obj.tariffs as Partial<TariffsMap>;
    const tariffs: TariffsMap = {
      Jardín: { ...DEFAULT_TARIFFS.Jardín, ...(rawTariffs['Jardín'] || {}) },
      Primaria: { ...DEFAULT_TARIFFS.Primaria, ...(rawTariffs['Primaria'] || {}) },
      Secundaria: { ...DEFAULT_TARIFFS.Secundaria, ...(rawTariffs['Secundaria'] || {}) },
      Personal: { ...DEFAULT_TARIFFS.Personal, ...(rawTariffs['Personal'] || {}) },
    };
    return {
      version: 2,
      cycleLabel: typeof obj.cycleLabel === 'string' ? obj.cycleLabel : `Ciclo ${new Date().getFullYear()}`,
      monthLabel: typeof obj.monthLabel === 'string' ? obj.monthLabel : undefined,
      tariffs,
      people: (obj.people as Record<string, unknown>[]).map((p) => ({
        id: String(p.id),
        category: normalizeCategoria(p.category ?? p.level),
        course: String(p.course ?? ''),
        name: String(p.name ?? ''),
      })),
      attendance: obj.attendance as AppState['attendance'],
      payments: (obj.payments as Record<string, unknown>[]).map((pay) => ({
        id: String(pay.id),
        date: String(pay.date),
        personId: String(pay.personId),
        category: normalizeCategoria(pay.category ?? 'Primaria'),
        course: String(pay.course ?? ''),
        personName: String(pay.personName ?? ''),
        concept: pay.concept === 'Pase Mensual' ? 'Pase Mensual' : 'Ticket Diario',
        quantity: Math.max(1, Number(pay.quantity) || 1),
        method: pay.method === 'Transferencia' ? 'Transferencia' : 'Efectivo',
        amount: Math.max(0, Number(pay.amount) || 0),
        note: typeof pay.note === 'string' ? pay.note : undefined,
      })),
      debtMethodByPerson:
        obj.debtMethodByPerson && typeof obj.debtMethodByPerson === 'object'
          ? (obj.debtMethodByPerson as AppState['debtMethodByPerson'])
          : {},
    };
  }

  // Upgrade v1 backup
  if (Array.isArray(obj.people) && obj.attendance && Array.isArray(obj.payments)) {
    const people: Person[] = (obj.people as Record<string, unknown>[]).map((p) => ({
      id: String(p.id),
      category: normalizeCategoria(p.level ?? p.category),
      course: String(p.course ?? ''),
      name: String(p.name ?? ''),
    }));
    const peopleById = new Map(people.map((p) => [p.id, p]));

    const attendance: AppState['attendance'] = {};
    for (const [dateISO, dayObj] of Object.entries(obj.attendance as Record<string, Record<string, unknown>>)) {
      const nextDay: Record<string, AttendanceCode> = {};
      for (const [pid, rawCode] of Object.entries(dayObj || {})) {
        const code = normalizeAttendanceCode(rawCode);
        if (code && code !== '-') nextDay[pid] = code;
      }
      if (Object.keys(nextDay).length > 0) attendance[dateISO] = nextDay;
    }

    const payments: Payment[] = (obj.payments as Record<string, unknown>[]).map((pay) => {
      const person = peopleById.get(String(pay.personId));
      const isPass = String(pay.concept ?? '').toLowerCase().includes('pase');
      return {
        id: String(pay.id),
        date: String(pay.date),
        personId: String(pay.personId),
        category: person?.category || 'Primaria',
        course: person?.course || '',
        personName: person?.name || '',
        concept: isPass ? 'Pase Mensual' : 'Ticket Diario',
        quantity: 1,
        method: pay.method === 'Transferencia' ? 'Transferencia' : 'Efectivo',
        amount: Math.max(0, Number(pay.amount) || 0),
        note: typeof pay.note === 'string' ? pay.note : undefined,
      };
    });

    return {
      version: 2,
      cycleLabel: typeof obj.cycleLabel === 'string' ? obj.cycleLabel : `Ciclo ${new Date().getFullYear()}`,
      tariffs: structuredClone(DEFAULT_TARIFFS),
      people,
      attendance,
      payments,
      debtMethodByPerson: {},
    };
  }

  return buildSeedState();
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildSeedState();
    return migrateAppState(JSON.parse(raw));
  } catch {
    return buildSeedState();
  }
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
