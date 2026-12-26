import React, { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import { AppState, CATEGORIAS, PersonLedger } from '../../types';
import { formatARS, formatDateShort } from '../../utils/format';
import { computeAllLedgers, getAvailableMonths, getCoursesForCategory } from '../../utils/ledger';

interface FamiliaTabProps {
  state: AppState;
}

interface SiblingSlot {
  category: string;
  course: string;
  personId: string;
}

export const FamiliaTab: React.FC<FamiliaTabProps> = ({ state }) => {
  const availableMonths = useMemo(() => getAvailableMonths(state), [state]);
  const [monthFilter, setMonthFilter] = useState<string>('Todos');
  const [copied, setCopied] = useState(false);

  const [slots, setSlots] = useState<SiblingSlot[]>([
    { category: 'Todos', course: 'Todos', personId: '' },
    { category: 'Todos', course: 'Todos', personId: '' },
    { category: 'Todos', course: 'Todos', personId: '' },
    { category: 'Todos', course: 'Todos', personId: '' },
  ]);

  const ledgers = useMemo(
    () => computeAllLedgers(state, monthFilter === 'Todos' ? undefined : monthFilter),
    [state, monthFilter]
  );

  const ledgerById = useMemo(
    () => new Map(ledgers.map((l) => [l.person.id, l])),
    [ledgers]
  );

  const updateSlot = (index: number, patch: Partial<SiblingSlot>) => {
    setSlots((prev) =>
      prev.map((slot, i) => {
        if (i !== index) return slot;
        const next = { ...slot, ...patch };
        if (patch.category !== undefined) {
          next.course = 'Todos';
          next.personId = '';
        } else if (patch.course !== undefined) {
          next.personId = '';
        }
        return next;
      })
    );
  };

  const clearAll = () => {
    setSlots([
      { category: 'Todos', course: 'Todos', personId: '' },
      { category: 'Todos', course: 'Todos', personId: '' },
      { category: 'Todos', course: 'Todos', personId: '' },
      { category: 'Todos', course: 'Todos', personId: '' },
    ]);
  };

  const selectedLedgers: PersonLedger[] = useMemo(() => {
    const seen = new Set<string>();
    const out: PersonLedger[] = [];
    for (const slot of slots) {
      if (!slot.personId || seen.has(slot.personId)) continue;
      const hit = ledgerById.get(slot.personId);
      if (hit) {
        seen.add(slot.personId);
        out.push(hit);
      }
    }
    return out;
  }, [slots, ledgerById]);

  const familyTotal = useMemo(() => {
    let consumedC = 0;
    let paidTickets = 0;
    let owedUnits = 0;
    let creditUnits = 0;
    let netBalance = 0;
    for (const l of selectedLedgers) {
      consumedC += l.consumedC;
      paidTickets += l.paidTicketsQty;
      owedUnits += l.owedUnits;
      creditUnits += l.creditUnits;
      netBalance += l.netBalance;
    }
    return { consumedC, paidTickets, owedUnits, creditUnits, netBalance };
  }, [selectedLedgers]);

  const formatShortDatesList = (dates: string[]): string => {
    if (dates.length === 0) return 'sin consumos';
    return dates.map((d) => formatDateShort(d).slice(0, 5)).join(', ');
  };

  const buildWhatsAppMessage = (): string => {
    if (selectedLedgers.length === 0) return '';
    const lines: string[] = [
      'Hola! Te paso el resumen del comedor (Yofrida - Escuela Nueva):',
    ];

    for (const l of selectedLedgers) {
      const datesText = formatShortDatesList(l.consumedDatesC);
      const stateText =
        l.netBalance < 0
          ? `Pendiente / Debe ${formatARS(Math.abs(l.netBalance))}`
          : l.netBalance > 0
          ? `${l.status} / ${formatARS(l.netBalance)}`
          : l.hasMonthlyPass
          ? 'Pase Mensual — Al Día ($ 0)'
          : 'Al Día ($ 0)';
      lines.push(
        `• ${l.person.name} (${l.person.course}): ${l.consumedC} viandas consumidas (${datesText}) | ${l.paidTicketsQty} pagadas -> ${stateText}`
      );
    }

    const totalText =
      familyTotal.netBalance < 0
        ? `Debe ${formatARS(Math.abs(familyTotal.netBalance))}`
        : familyTotal.netBalance > 0
        ? `A Favor ${formatARS(familyTotal.netBalance)}`
        : 'Al Día ($0)';
    lines.push(`➡ Total Familia: ${totalText}`);

    return lines.join('\n');
  };

  const handleCopy = async () => {
    const text = buildWhatsAppMessage();
    if (!text) return;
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Resumen familiar
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Seleccioná hasta 4 hermanos con filtros en cascada y enviá el detalle por WhatsApp
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filtrar por mes"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="Todos">Todo el período</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={clearAll}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Limpiar</span>
          </button>
        </div>
      </div>

      {/* 4 Cascading Sibling Slots */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        {slots.map((slot, idx) => {
          const courses = getCoursesForCategory(state.people, slot.category);
          const peopleOptions = state.people
            .filter((p) => {
              if (slot.category !== 'Todos' && p.category !== slot.category) return false;
              if (slot.course !== 'Todos' && p.course !== slot.course) return false;
              return true;
            })
            .sort((a, b) => a.name.localeCompare(b.name, 'es-AR'));

          return (
            <div
              key={idx}
              className="grid grid-cols-1 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Hermano {idx + 1} · Categoría
                </label>
                <select
                  value={slot.category}
                  onChange={(e) => updateSlot(idx, { category: e.target.value })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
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
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Curso / Sala / Rol
                </label>
                <select
                  value={slot.course}
                  onChange={(e) => updateSlot(idx, { course: e.target.value })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                >
                  <option value="Todos">Todos</option>
                  {courses.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-6">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Nombre
                </label>
                <select
                  value={slot.personId}
                  onChange={(e) => updateSlot(idx, { personId: e.target.value })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
                >
                  <option value="">— Sin seleccionar —</option>
                  {peopleOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.course}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </section>

      {/* Consolidated Family Table */}
      {selectedLedgers.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
          Seleccioná al menos un integrante para calcular el resumen familiar.
        </div>
      ) : (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-3 py-2.5">Nombre</th>
                  <th className="px-2.5 py-2.5 text-center">Cons. (C)</th>
                  <th className="px-2.5 py-2.5 text-center">Pagadas</th>
                  <th className="px-2.5 py-2.5 text-center">Adeud. / A Fav.</th>
                  <th className="px-3 py-2.5 text-right">Saldo Neto ($)</th>
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="px-3 py-2.5">Días que Consumió (Fechas C)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedLedgers.map((l) => {
                  const color =
                    l.netBalance < 0
                      ? 'text-red-700'
                      : l.netBalance > 0
                      ? 'text-emerald-700'
                      : 'text-slate-600';
                  return (
                    <tr key={l.person.id}>
                      <td className="px-3 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {l.person.name}
                        <p className="text-xs font-normal text-slate-500">{l.person.course}</p>
                      </td>
                      <td className="px-2.5 py-3 text-center font-mono tabular-nums">
                        {l.consumedC}
                      </td>
                      <td className="px-2.5 py-3 text-center font-mono tabular-nums">
                        {l.paidTicketsQty}
                      </td>
                      <td className={`px-2.5 py-3 text-center font-mono font-semibold tabular-nums ${color}`}>
                        {l.hasMonthlyPass
                          ? 'Pase'
                          : l.owedUnits > 0
                          ? `${l.owedUnits} ad.`
                          : l.creditUnits > 0
                          ? `${l.creditUnits} fav.`
                          : '0'}
                      </td>
                      <td className={`px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${color}`}>
                        {formatARS(l.netBalance)}
                      </td>
                      <td className={`px-3 py-3 text-xs font-semibold whitespace-nowrap ${color}`}>
                        {l.status}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600 font-mono tabular-nums">
                        {formatShortDatesList(l.consumedDatesC)}
                      </td>
                    </tr>
                  );
                })}
                {/* Consolidated Total Row */}
                <tr className="border-t-2 border-slate-300 bg-slate-900 text-white font-semibold">
                  <td className="px-3 py-3.5 text-sm">TOTAL FAMILIA</td>
                  <td className="px-2.5 py-3.5 text-center font-mono tabular-nums">
                    {familyTotal.consumedC}
                  </td>
                  <td className="px-2.5 py-3.5 text-center font-mono tabular-nums">
                    {familyTotal.paidTickets}
                  </td>
                  <td className="px-2.5 py-3.5 text-center font-mono tabular-nums">
                    {familyTotal.owedUnits > 0
                      ? `${familyTotal.owedUnits} ad.`
                      : familyTotal.creditUnits > 0
                      ? `${familyTotal.creditUnits} fav.`
                      : '0'}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono text-base tabular-nums whitespace-nowrap">
                    {formatARS(familyTotal.netBalance)}
                  </td>
                  <td className="px-3 py-3.5 text-xs whitespace-nowrap" colSpan={2}>
                    {familyTotal.netBalance < 0
                      ? `Pendiente a abonar`
                      : familyTotal.netBalance > 0
                      ? `Saldo a favor`
                      : `Al Día ($0)`}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Mensaje listo para enviar por WhatsApp con el detalle de fechas y saldo consolidado.
            </p>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Mensaje copiado' : 'Copiar resumen para WhatsApp'}</span>
            </button>
          </div>

          <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-sans text-xs leading-relaxed text-slate-700">
            {buildWhatsAppMessage()}
          </pre>
        </section>
      )}
    </div>
  );
};
