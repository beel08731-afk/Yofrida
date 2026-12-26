import React, { useMemo, useState } from 'react';
import { Calendar, Check, Copy, Printer } from 'lucide-react';
import { AppState } from '../../types';
import {
  formatARS,
  formatDateLong,
  formatDateShort,
  getTodayISO,
} from '../../utils/format';
import { computeDailyClosing, getRecordedDates } from '../../utils/ledger';
import { YofridaMark } from '../YofridaMark';

interface CierreDiarioTabProps {
  state: AppState;
  selectedDate: string;
  onChangeDate: (date: string) => void;
}

export const CierreDiarioTab: React.FC<CierreDiarioTabProps> = ({
  state,
  selectedDate,
  onChangeDate,
}) => {
  const [copied, setCopied] = useState(false);
  const today = getTodayISO();

  const recordedDates = useMemo(
    () => getRecordedDates(state, today),
    [state, today]
  );

  const dateOptions = useMemo(() => {
    const set = new Set([today, selectedDate, ...recordedDates]);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [today, selectedDate, recordedDates]);

  const summary = useMemo(
    () => computeDailyClosing(selectedDate, state),
    [selectedDate, state]
  );

  const monthName = useMemo(() => {
    const [y, m] = summary.monthKey.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('es-AR', {
      month: 'long',
      year: 'numeric',
    });
  }, [summary.monthKey]);

  const buildWhatsAppText = () => {
    return [
      `*CIERRE DIARIO — YOFRIDA (Escuela Nueva)*`,
      `Fecha: ${formatDateLong(selectedDate)}`,
      ``,
      `• Viandas del Día (C): *${summary.viandasDayC}*`,
      `• Efectivo del Día: *${formatARS(summary.cashDay)}*`,
      `• Transferencia del Día: *${formatARS(summary.transferDay)}*`,
      `• *Total Recaudado Hoy: ${formatARS(summary.totalDay)}*`,
      ``,
      `*Resumen Acumulado (${monthName})*`,
      `• Viandas consumidas (C): ${summary.monthViandasC}`,
      `• Tickets cobrados: ${summary.monthTicketsPaidQty} u.`,
      `• Pases mensuales: ${summary.monthPassesPaidCount} (${formatARS(summary.monthPassesPaidTotal)})`,
      `• Total recaudado en el mes: *${formatARS(summary.monthTotalCollected)}*`,
      `• Saldo adeudado / fiado: ${formatARS(summary.totalDebtPending)} (${summary.debtorsCount} personas)`,
    ].join('\n');
  };

  const handleCopy = async () => {
    const text = buildWhatsAppText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Cierre diario
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Vista ejecutiva de una sola página · {state.cycleLabel}
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-52">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                aria-label="Seleccionar fecha"
                value={selectedDate}
                onChange={(e) => onChangeDate(e.target.value)}
                className="w-full min-h-[44px] appearance-none rounded-lg border border-slate-300 bg-white pl-9 pr-8 text-sm font-medium text-slate-900"
              >
                {dateOptions.map((d) => (
                  <option key={d} value={d}>
                    {formatDateShort(d)}{d === today ? ' — Hoy' : ''}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="date"
              aria-label="Elegir otra fecha"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onChangeDate(e.target.value);
              }}
              className="min-h-[44px] w-12 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-700 sm:w-auto sm:px-3"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copiado' : 'Copiar resumen'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>Imprimir / PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Single-page printable executive sheet */}
      <section className="print-sheet rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
        {/* Header with logo slot */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="flex items-center gap-3.5">
            <YofridaMark size={44} className="shrink-0" />
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                Yofrida · Comedor Escuela Nueva
              </h2>
              <p className="mt-0.5 text-sm text-slate-600 capitalize">
                {formatDateLong(selectedDate)}
                {selectedDate === today ? ' · Día actual' : ''}
              </p>
            </div>
          </div>
          <div className="hidden text-right sm:block">
            <p className="text-xs font-medium text-slate-500">Cierre diario</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {formatDateShort(selectedDate)}
            </p>
          </div>
        </div>

        {/* 4 Mandatory Daily Cards */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Viandas del Día (C)</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {summary.viandasDayC}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              Lleva vianda (L): {summary.takeawayDayL} · Aus.: {summary.absentDayA}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Efectivo del Día ($)</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {formatARS(summary.cashDay)}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              {summary.cashDayCount} {summary.cashDayCount === 1 ? 'pago' : 'pagos'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">Transferencia del Día ($)</p>
            <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {formatARS(summary.transferDay)}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              {summary.transferDayCount} {summary.transferDayCount === 1 ? 'pago' : 'pagos'}
            </p>
          </div>

          <div className="rounded-xl bg-slate-900 p-4 text-white sm:p-5">
            <p className="text-xs font-medium text-slate-300">Total Recaudado Hoy ($)</p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums">
              {formatARS(summary.totalDay)}
            </p>
            <p className="mt-1.5 text-xs text-slate-300 tabular-nums">
              {summary.cashDayCount + summary.transferDayCount} movimientos
            </p>
          </div>
        </div>

        {/* Bloque Resumen Acumulado del Mes */}
        <div className="mt-7 border-t border-slate-200 pt-6">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              Resumen Acumulado del Mes
            </h3>
            <span className="text-xs font-medium text-slate-500 capitalize">
              {monthName}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Viandas Consumidas en el Mes (C)
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {summary.monthViandasC}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Tickets Cobrados en el Mes
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {summary.monthTicketsPaidQty} u.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Pases Mensuales Cobrados
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatARS(summary.monthPassesPaidTotal)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {summary.monthPassesPaidCount}{' '}
                {summary.monthPassesPaidCount === 1 ? 'pase' : 'pases'}
              </p>
            </div>

            <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-4">
              <p className="text-xs font-medium text-teal-900">
                Total Recaudado en el Mes
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-teal-950 tabular-nums">
                {formatARS(summary.monthTotalCollected)}
              </p>
            </div>

            <div className="rounded-lg border border-red-200 bg-red-50/50 p-4">
              <p className="text-xs font-medium text-red-900">
                Saldo Adeudado / Fiado Pendiente
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-red-700 tabular-nums">
                {formatARS(summary.totalDebtPending)}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Personas con Deuda Pendiente
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {summary.debtorsCount}
              </p>
            </div>
          </div>
        </div>

        {/* Print-only signature lines */}
        <div className="print-grid mt-10 hidden grid-cols-2 gap-8 pt-6 text-xs text-slate-500">
          <div className="border-t border-slate-300 pt-2">
            Firma responsable comedor (Yofrida)
          </div>
          <div className="border-t border-slate-300 pt-2">
            Recibió gerencia / administración
          </div>
        </div>
      </section>
    </div>
  );
};
