import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { AppState, CATEGORIAS, PaymentMethod } from '../../types';
import { formatARS, normalizeText } from '../../utils/format';
import {
  computeAllLedgers,
  getAvailableMonths,
  getCoursesForCategory,
} from '../../utils/ledger';

interface CuentaCorrienteTabProps {
  state: AppState;
  onSetDebtMethod: (personId: string, method: PaymentMethod) => void;
}

export const CuentaCorrienteTab: React.FC<CuentaCorrienteTabProps> = ({
  state,
  onSetDebtMethod,
}) => {
  const [catFilter, setCatFilter] = useState<string>('Todos');
  const [courseFilter, setCourseFilter] = useState<string>('Todos');
  const [monthFilter, setMonthFilter] = useState<string>('Todos');
  const [onlyPending, setOnlyPending] = useState<boolean>(false);
  const [query, setQuery] = useState<string>('');

  const availableMonths = useMemo(() => getAvailableMonths(state), [state]);

  const ledgers = useMemo(
    () => computeAllLedgers(state, monthFilter === 'Todos' ? undefined : monthFilter),
    [state, monthFilter]
  );

  const courses = useMemo(
    () => getCoursesForCategory(state.people, catFilter),
    [state.people, catFilter]
  );

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return ledgers
      .filter((l) => {
        if (catFilter !== 'Todos' && l.person.category !== catFilter) return false;
        if (courseFilter !== 'Todos' && l.person.course !== courseFilter) return false;
        if (onlyPending && l.status !== 'Pendiente') return false;
        if (q && !normalizeText(`${l.person.name} ${l.person.course}`).includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (onlyPending) return a.netBalance - b.netBalance;
        const byCat = CATEGORIAS.indexOf(a.person.category) - CATEGORIAS.indexOf(b.person.category);
        if (byCat !== 0) return byCat;
        return a.person.name.localeCompare(b.person.name, 'es-AR');
      });
  }, [ledgers, catFilter, courseFilter, onlyPending, query]);

  const summary = useMemo(() => {
    let totalConsumedC = 0;
    let totalTicketsPaid = 0;
    let totalCreditUnits = 0;
    let totalOwedUnits = 0;
    let pendingPeople = 0;
    let totalDebtARS = 0;

    for (const l of filtered) {
      totalConsumedC += l.consumedC;
      totalTicketsPaid += l.paidTicketsQty;
      totalCreditUnits += l.creditUnits;
      totalOwedUnits += l.owedUnits;
      if (l.status === 'Pendiente') {
        pendingPeople += 1;
        totalDebtARS += l.debtAmount;
      }
    }
    return {
      totalConsumedC,
      totalTicketsPaid,
      totalCreditUnits,
      totalOwedUnits,
      pendingPeople,
      totalDebtARS,
    };
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Cuenta corriente
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Elegí Efectivo o Transferencia por fila para recalcular el saldo al instante
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOnlyPending((prev) => !prev)}
          aria-pressed={onlyPending}
          className={`min-h-[44px] self-start rounded-lg border px-4 text-sm font-medium transition-colors sm:self-auto whitespace-nowrap cursor-pointer ${
            onlyPending
              ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
          }`}
        >
          {onlyPending ? 'Mostrando solo pendientes' : 'Solo con deuda / Pendiente'}
        </button>
      </div>

      {/* 6 Mandatory Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Viandas Consumidas (C)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.totalConsumedC}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Tickets Pagados</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.totalTicketsPaid}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">A Favor (Prepagas)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {summary.totalCreditUnits}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Adeudadas (Fiadas)</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {summary.totalOwedUnits}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Personas Pendientes</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.pendingPeople}
          </p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5">
          <p className="text-[11px] font-medium text-red-800">Deuda Pendiente ($)</p>
          <p className="mt-1 font-mono text-xl font-semibold text-red-700 tabular-nums">
            {formatARS(summary.totalDebtARS)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
        <div className="sm:col-span-2">
          <label htmlFor="cc-month" className="mb-1 block text-xs font-medium text-slate-600">
            Mes
          </label>
          <select
            id="cc-month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
          >
            <option value="Todos">Todos</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="cc-cat" className="mb-1 block text-xs font-medium text-slate-600">
            Categoría
          </label>
          <select
            id="cc-cat"
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value);
              setCourseFilter('Todos');
            }}
            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="Todos">Todas</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="cc-course" className="mb-1 block text-xs font-medium text-slate-600">
            Curso / Sala / Rol
          </label>
          <select
            id="cc-course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="Todos">Todos</option>
            {courses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="cc-search" className="mb-1 block text-xs font-medium text-slate-600">
            Buscar nombre
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="cc-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Apellido o nombre..."
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-9 text-sm text-slate-900"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Automatic Ledger Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            {onlyPending
              ? 'No hay personas con saldo pendiente en este filtro.'
              : 'No se encontraron registros.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-medium text-slate-600">
                  <th className="px-3 py-2.5">Categoría</th>
                  <th className="px-3 py-2.5">Curso / Rol</th>
                  <th className="px-3 py-2.5">Nombre</th>
                  <th className="px-3 py-2.5">Modalidad / Pase</th>
                  <th className="px-2.5 py-2.5 text-center">Cons. (C)</th>
                  <th className="px-2.5 py-2.5 text-center">Pagados</th>
                  <th className="px-2.5 py-2.5 text-center">Dif. (C - P)</th>
                  <th className="px-3 py-2.5">Medio Pago (Deuda)</th>
                  <th className="px-3 py-2.5 text-right">Saldo Neto ($)</th>
                  <th className="px-3 py-2.5 text-right">Estado Cuenta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => {
                  const statusColor =
                    l.status === 'Pendiente'
                      ? 'text-red-700'
                      : l.status.startsWith('A Favor')
                      ? 'text-emerald-700'
                      : 'text-slate-600';
                  const diffValue = l.hasMonthlyPass ? 0 : l.consumedC - l.paidTicketsQty;

                  return (
                    <tr key={l.person.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {l.person.category}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {l.person.course}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {l.person.name}
                      </td>
                      <td className="px-3 py-2.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {l.modality}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-slate-900 tabular-nums">
                        {l.consumedC}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-slate-700 tabular-nums">
                        {l.paidTicketsQty}
                      </td>
                      <td className={`px-2.5 py-2.5 text-center font-mono font-semibold tabular-nums ${statusColor}`}>
                        {l.hasMonthlyPass
                          ? '0'
                          : diffValue > 0
                          ? `${diffValue} ad.`
                          : diffValue < 0
                          ? `${Math.abs(diffValue)} fav.`
                          : '0'}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Medio de pago para ${l.person.name}`}
                          value={l.debtMethod}
                          onChange={(e) =>
                            onSetDebtMethod(l.person.id, e.target.value as PaymentMethod)
                          }
                          className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        >
                          <option value="Efectivo">Efectivo</option>
                          <option value="Transferencia">Transferencia</option>
                        </select>
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${statusColor}`}>
                        {formatARS(l.netBalance)}
                      </td>
                      <td className={`px-3 py-2.5 text-right text-xs font-semibold whitespace-nowrap ${statusColor}`}>
                        {l.status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
