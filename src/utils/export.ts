import { AppState } from '../types';
import { migrateAppState } from '../data/seed';
import { getTodayISO } from './format';
import { computeAllLedgers } from './ledger';

export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportJSONBackup(state: AppState): void {
  const today = getTodayISO();
  const payload = {
    ...state,
    exportedAt: new Date().toISOString(),
  };
  downloadFile(
    JSON.stringify(payload, null, 2),
    `yofrida-escuela-nueva-respaldo-${today}.json`,
    'application/json;charset=utf-8'
  );
}

function escapeCSV(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCSVSummary(state: AppState): void {
  const today = getTodayISO();
  const ledgers = computeAllLedgers(state);
  const sep = ';';

  const lines: string[] = [];
  lines.push(['CUENTA CORRIENTE - YOFRIDA ESCUELA NUEVA', today].join(sep));
  lines.push(
    [
      'Categoría',
      'Curso / Sala / Rol',
      'Nombre',
      'Modalidad / Pase',
      'Viandas Consumidas (C)',
      'Tickets Pagados',
      'A Favor / Adeudadas',
      'Medio de Pago (Deuda)',
      'Saldo Neto ($)',
      'Estado Cuenta',
    ].join(sep)
  );

  for (const l of ledgers) {
    lines.push(
      [
        l.person.category,
        l.person.course,
        l.person.name,
        l.modality,
        l.consumedC,
        l.paidTicketsQty,
        l.unitsDiff,
        l.debtMethod,
        l.netBalance,
        l.status,
      ]
        .map(escapeCSV)
        .join(sep)
    );
  }

  lines.push('');
  lines.push(['COBROS Y PAGOS'].join(sep));
  lines.push(
    ['Fecha', 'Categoría', 'Curso / Sala / Rol', 'Nombre', 'Concepto', 'Cant. Viandas', 'Medio de Pago', 'Importe Cobrado ($)'].join(sep)
  );

  const sortedPayments = [...state.payments].sort((a, b) => b.date.localeCompare(a.date));
  for (const p of sortedPayments) {
    lines.push(
      [p.date, p.category, p.course, p.personName, p.concept, p.quantity, p.method, p.amount]
        .map(escapeCSV)
        .join(sep)
    );
  }

  downloadFile('\uFEFF' + lines.join('\r\n'), `yofrida-resumen-${today}.csv`, 'text/csv;charset=utf-8');
}

export function validateImportedJSON(
  raw: string
): { ok: true; state: AppState } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.people) ||
      !parsed.attendance ||
      !Array.isArray(parsed.payments)
    ) {
      return { ok: false, error: 'El archivo no tiene el formato válido de respaldo de Yofrida.' };
    }
    return {
      ok: true,
      state: migrateAppState(parsed),
    };
  } catch {
    return { ok: false, error: 'No se pudo leer el archivo JSON. Verificá que no esté dañado.' };
  }
}
