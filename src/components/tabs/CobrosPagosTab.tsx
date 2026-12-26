import React, { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Search, Trash2, X } from 'lucide-react';
import {
  AppState,
  CATEGORIAS,
  PAYMENT_CONCEPTS,
  Payment,
  PaymentConcept,
  PaymentMethod,
} from '../../types';
import {
  formatARS,
  formatDateShort,
  generateId,
  getTodayISO,
  normalizeText,
} from '../../utils/format';
import {
  computeSuggestedPaymentAmount,
  getCoursesForCategory,
  getUnitPrice,
} from '../../utils/ledger';

interface CobrosPagosTabProps {
  state: AppState;
  selectedDate: string;
  onAddPayment: (payment: Payment) => void;
  onDeletePayment: (paymentId: string) => void;
}

export const CobrosPagosTab: React.FC<CobrosPagosTabProps> = ({
  state,
  selectedDate,
  onAddPayment,
  onDeletePayment,
}) => {
  const today = getTodayISO();

  // Form state with cascading selectors
  const [formCategory, setFormCategory] = useState<string>('Todos');
  const [formCourse, setFormCourse] = useState<string>('Todos');
  const [personId, setPersonId] = useState<string>(state.people[0]?.id || '');
  const [date, setDate] = useState<string>(selectedDate || today);
  const [concept, setConcept] = useState<PaymentConcept>('Ticket Diario');
  const [quantity, setQuantity] = useState<number>(1);
  const [method, setMethod] = useState<PaymentMethod>('Efectivo');
  const [amountStr, setAmountStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [feedback, setFeedback] = useState<string>('');

  // List filters
  const [listDateFilter, setListDateFilter] = useState<string>('');
  const [listSearch, setListSearch] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedDate) setDate(selectedDate);
  }, [selectedDate]);

  const formCourses = useMemo(
    () => getCoursesForCategory(state.people, formCategory),
    [state.people, formCategory]
  );

  const formPeople = useMemo(() => {
    return state.people
      .filter((p) => {
        if (formCategory !== 'Todos' && p.category !== formCategory) return false;
        if (formCourse !== 'Todos' && p.course !== formCourse) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es-AR'));
  }, [state.people, formCategory, formCourse]);

  useEffect(() => {
    if (formPeople.length > 0 && !formPeople.some((p) => p.id === personId)) {
      setPersonId(formPeople[0].id);
    }
  }, [formPeople, personId]);

  const selectedPerson = useMemo(
    () => state.people.find((p) => p.id === personId),
    [state.people, personId]
  );

  const effectiveCategory = selectedPerson?.category || 'Primaria';

  const autoAmount = useMemo(
    () =>
      computeSuggestedPaymentAmount(
        effectiveCategory,
        concept,
        method,
        quantity,
        state.tariffs
      ),
    [effectiveCategory, concept, method, quantity, state.tariffs]
  );

  const unitPrice = useMemo(
    () => getUnitPrice(effectiveCategory, concept, method, state.tariffs),
    [effectiveCategory, concept, method, state.tariffs]
  );

  useEffect(() => {
    setAmountStr(String(autoAmount));
  }, [autoAmount]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPerson || !date) return;
    const numericAmount = Math.round(Number(amountStr) || 0);
    if (numericAmount < 0) return;

    onAddPayment({
      id: generateId('pay'),
      date,
      personId: selectedPerson.id,
      category: selectedPerson.category,
      course: selectedPerson.course,
      personName: selectedPerson.name,
      concept,
      quantity: Math.max(1, Math.round(quantity) || 1),
      method,
      amount: numericAmount,
      note: note.trim() || undefined,
    });

    setNote('');
    setQuantity(1);
    setFeedback(
      `Pago registrado: ${selectedPerson.name} · ${formatARS(numericAmount)} (${method})`
    );
    setTimeout(() => setFeedback(''), 3000);
  };

  const visiblePayments = useMemo(() => {
    const q = normalizeText(listSearch);
    return state.payments
      .filter((p) => {
        if (listDateFilter && p.date !== listDateFilter) return false;
        if (q && !normalizeText(`${p.personName} ${p.course} ${p.concept}`).includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const byDate = b.date.localeCompare(a.date);
        return byDate !== 0 ? byDate : b.id.localeCompare(a.id);
      });
  }, [state.payments, listDateFilter, listSearch]);

  const visibleTotals = useMemo(() => {
    let cash = 0;
    let transfer = 0;
    for (const p of visiblePayments) {
      if (p.method === 'Efectivo') cash += p.amount;
      else transfer += p.amount;
    }
    return { cash, transfer, total: cash + transfer };
  }, [visiblePayments]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Cobros y pagos
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Cálculo automático según Categoría, Concepto, Medio de Pago y Cantidad
        </p>
      </div>

      {/* Registration Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label htmlFor="pay-cat" className="mb-1 block text-xs font-medium text-slate-600">
              Categoría
            </label>
            <select
              id="pay-cat"
              value={formCategory}
              onChange={(e) => {
                setFormCategory(e.target.value);
                setFormCourse('Todos');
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
            <label htmlFor="pay-course" className="mb-1 block text-xs font-medium text-slate-600">
              Curso / Sala / Rol
            </label>
            <select
              id="pay-course"
              value={formCourse}
              onChange={(e) => setFormCourse(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="Todos">Todos</option>
              {formCourses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-6">
            <label htmlFor="pay-person" className="mb-1 block text-xs font-medium text-slate-600">
              Nombre
            </label>
            <select
              id="pay-person"
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              required
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
            >
              {formPeople.length === 0 ? (
                <option value="">Sin personas en este filtro</option>
              ) : (
                formPeople.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.category} · {p.course}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="pay-date" className="mb-1 block text-xs font-medium text-slate-600">
              Fecha
            </label>
            <input
              id="pay-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="pay-concept" className="mb-1 block text-xs font-medium text-slate-600">
              Concepto
            </label>
            <select
              id="pay-concept"
              value={concept}
              onChange={(e) => {
                const next = e.target.value as PaymentConcept;
                setConcept(next);
                if (next === 'Pase Mensual') setQuantity(1);
              }}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              {PAYMENT_CONCEPTS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="pay-qty" className="mb-1 block text-xs font-medium text-slate-600">
              Cant. Viandas
            </label>
            <input
              id="pay-qty"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.round(Number(e.target.value) || 1)))}
              required
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-semibold text-slate-900 tabular-nums"
            />
          </div>

          <div className="sm:col-span-4">
            <span className="mb-1 block text-xs font-medium text-slate-600">
              Medio de Pago
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              {(['Efectivo', 'Transferencia'] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`min-h-[38px] rounded-md px-3 text-sm font-medium transition-colors cursor-pointer ${
                    method === m
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="pay-amount" className="mb-1 block text-xs font-medium text-slate-600">
              Importe Cobrado ($ ARS)
            </label>
            <input
              id="pay-amount"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              required
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-base font-semibold text-slate-900 tabular-nums"
            />
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {effectiveCategory} · {formatARS(unitPrice)} × {quantity} = {formatARS(autoAmount)}
            </p>
          </div>

          <div className="sm:col-span-5">
            <label htmlFor="pay-note" className="mb-1 block text-xs font-medium text-slate-600">
              Nota (opcional)
            </label>
            <input
              id="pay-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej: Pago parcial, prepago semanal..."
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              disabled={!selectedPerson}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Registrar pago</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-800">
            <Check className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
      </form>

      {/* Payments History with date/name filters */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Pagos registrados ({visiblePayments.length})
            </h2>
            <p className="text-xs text-slate-600 tabular-nums">
              Efectivo: <strong>{formatARS(visibleTotals.cash)}</strong> · Transferencia:{' '}
              <strong>{formatARS(visibleTotals.transfer)}</strong> · Total:{' '}
              <strong className="text-slate-900">{formatARS(visibleTotals.total)}</strong>
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-4 flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Filtrar por fecha"
                value={listDateFilter}
                onChange={(e) => setListDateFilter(e.target.value)}
                className="flex-1 min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
              {listDateFilter && (
                <button
                  type="button"
                  onClick={() => setListDateFilter('')}
                  className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Todas
                </button>
              )}
            </div>
            <div className="sm:col-span-8 relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Filtrar por nombre, curso o concepto..."
                className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400"
              />
              {listSearch && (
                <button
                  type="button"
                  onClick={() => setListSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {visiblePayments.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            No hay pagos registrados con ese filtro.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  <th className="px-4 py-2.5">Fecha</th>
                  <th className="px-4 py-2.5">Persona</th>
                  <th className="px-4 py-2.5">Concepto</th>
                  <th className="px-3 py-2.5 text-center">Cant.</th>
                  <th className="px-4 py-2.5">Medio</th>
                  <th className="px-4 py-2.5 text-right">Importe</th>
                  <th className="px-4 py-2.5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visiblePayments.map((p) => {
                  const isConfirming = confirmDeleteId === p.id;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateShort(p.date)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{p.personName}</p>
                        <p className="text-xs text-slate-500">
                          {p.category} · {p.course}
                          {p.note ? ` · ${p.note}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {p.concept}
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-slate-700 tabular-nums">
                        {p.quantity}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {p.method}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatARS(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePayment(p.id);
                                setConfirmDeleteId(null);
                              }}
                              className="min-h-[34px] rounded-md bg-red-600 px-2.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
                            >
                              Borrar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            aria-label={`Eliminar pago de ${p.personName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
