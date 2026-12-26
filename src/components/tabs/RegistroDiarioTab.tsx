import React, { useMemo, useState } from 'react';
import { Calendar, Search, X } from 'lucide-react';
import {
  ATTENDANCE_CODES,
  ATTENDANCE_META,
  AppState,
  AttendanceCode,
  CATEGORIAS,
} from '../../types';
import {
  formatDateShort,
  formatWeekdayChip,
  getTodayISO,
  normalizeText,
} from '../../utils/format';
import { getCoursesForCategory } from '../../utils/ledger';

interface RegistroDiarioTabProps {
  state: AppState;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  onSetAttendance: (dateISO: string, personId: string, code: AttendanceCode) => void;
}

export const RegistroDiarioTab: React.FC<RegistroDiarioTabProps> = ({
  state,
  selectedDate,
  onChangeDate,
  onSetAttendance,
}) => {
  const [catFilter, setCatFilter] = useState<string>('Todos');
  const [courseFilter, setCourseFilter] = useState<string>('Todos');
  const [query, setQuery] = useState('');
  const today = getTodayISO();

  const courses = useMemo(
    () => getCoursesForCategory(state.people, catFilter),
    [state.people, catFilter]
  );

  const selectedMonth = selectedDate.slice(0, 7);

  const monthDays = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const totalDays = new Date(year, month, 0).getDate();
    const list: string[] = [];
    for (let d = 1; d <= totalDays; d++) {
      list.push(`${selectedMonth}-${String(d).padStart(2, '0')}`);
    }
    return list;
  }, [selectedMonth]);

  const monthOptions = useMemo(() => {
    const years = new Set<number>([Number(today.slice(0, 4)), Number(selectedMonth.slice(0, 4))]);
    Object.keys(state.attendance).forEach((d) => {
      if (/^\d{4}-/.test(d)) years.add(Number(d.slice(0, 4)));
    });
    state.payments.forEach((p) => {
      if (/^\d{4}-/.test(p.date)) years.add(Number(p.date.slice(0, 4)));
    });
    const list: { value: string; label: string }[] = [];
    for (const y of Array.from(years).sort((a, b) => a - b)) {
      for (let m = 1; m <= 12; m++) {
        const value = `${y}-${String(m).padStart(2, '0')}`;
        const rawLabel = new Date(y, m - 1, 1).toLocaleDateString('es-AR', {
          month: 'long',
          year: 'numeric',
        });
        list.push({
          value,
          label: rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1),
        });
      }
    }
    return list;
  }, [today, selectedMonth, state.attendance, state.payments]);

  const activePassPersonIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of state.payments) {
      if (p.concept === 'Pase Mensual' && p.date.startsWith(selectedMonth)) {
        set.add(p.personId);
      }
    }
    return set;
  }, [state.payments, selectedMonth]);

  const monthLabel = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('es-AR', {
      month: 'long',
      year: 'numeric',
    });
  }, [selectedMonth]);

  const filteredPeople = useMemo(() => {
    const q = normalizeText(query);
    return state.people
      .filter((p) => {
        if (catFilter !== 'Todos' && p.category !== catFilter) return false;
        if (courseFilter !== 'Todos' && p.course !== courseFilter) return false;
        if (q && !normalizeText(`${p.name} ${p.course}`).includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es-AR'));
  }, [state.people, catFilter, courseFilter, query]);

  const dayEntries = state.attendance[selectedDate] || {};

  // Monthly C count per person
  const monthlyCCountByPerson = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of monthDays) {
      const dm = state.attendance[d];
      if (!dm) continue;
      for (const [pid, code] of Object.entries(dm)) {
        if (code === 'C') {
          map.set(pid, (map.get(pid) || 0) + 1);
        }
      }
    }
    return map;
  }, [monthDays, state.attendance]);

  const filteredDayTotalC = useMemo(() => {
    let count = 0;
    for (const p of filteredPeople) {
      if (dayEntries[p.id] === 'C') count += 1;
    }
    return count;
  }, [filteredPeople, dayEntries]);

  const filteredMonthTotalC = useMemo(() => {
    let sum = 0;
    for (const p of filteredPeople) {
      sum += monthlyCCountByPerson.get(p.id) || 0;
    }
    return sum;
  }, [filteredPeople, monthlyCCountByPerson]);

  const handleMonthChange = (nextMonth: string) => {
    if (!nextMonth || !/^\d{4}-\d{2}$/.test(nextMonth)) return;
    if (nextMonth === today.slice(0, 7)) onChangeDate(today);
    else onChangeDate(`${nextMonth}-01`);
  };

  const isTodaySelected = selectedDate === today;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Registro
          </h1>
          <p className="mt-1 text-sm text-slate-500 capitalize">
            {monthLabel} ·{' '}
            <span className="font-medium text-teal-800 normal-case tabular-nums">
              Total Viandas (C) hoy: {filteredDayTotalC}
            </span>{' '}
            <span className="normal-case tabular-nums">
              · En el mes: {filteredMonthTotalC}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <label htmlFor="registro-month-select" className="sr-only">
              Elegir mes
            </label>
            <select
              id="registro-month-select"
              value={selectedMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            >
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              aria-label="Fecha exacta"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onChangeDate(e.target.value);
              }}
              className={`min-h-[44px] rounded-lg border pl-9 pr-3 text-sm font-medium focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 ${
                isTodaySelected
                  ? 'border-teal-600 bg-teal-50/70 text-teal-950'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            />
          </div>
          {!isTodaySelected && (
            <button
              type="button"
              onClick={() => onChangeDate(today)}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              Ir a hoy
            </button>
          )}
        </div>
      </div>

      {/* Scrollable full month strip highlighting today and C count per day */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5" aria-label="Días del mes">
        {monthDays.map((d) => {
          const { weekday, day } = formatWeekdayChip(d);
          const active = d === selectedDate;
          const isToday = d === today;
          const dm = state.attendance[d] || {};
          const dayC = Object.values(dm).filter((c) => c === 'C').length;
          const hasAny = Object.values(dm).some((c) => c && c !== '-');
          return (
            <button
              key={d}
              type="button"
              onClick={() => onChangeDate(d)}
              className={`flex min-h-[60px] min-w-[48px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-center transition-colors shrink-0 cursor-pointer ${
                active
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : isToday
                  ? 'border-teal-400 bg-teal-50 text-teal-900 hover:bg-teal-100'
                  : hasAny
                  ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  : 'border-slate-200 bg-slate-50/70 text-slate-500 hover:bg-white'
              }`}
            >
              <span className={`text-[10px] font-medium ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                {isToday ? 'Hoy' : weekday}
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums leading-tight">{day}</span>
              <span
                className={`mt-0.5 text-[10px] font-mono tabular-nums leading-none ${
                  active ? 'text-teal-100' : dayC > 0 ? 'font-semibold text-teal-700' : 'text-transparent'
                }`}
              >
                {dayC > 0 ? `${dayC}C` : '0'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Cascading filters */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
        <div className="sm:col-span-3">
          <label htmlFor="reg-cat" className="mb-1 block text-xs font-medium text-slate-600">
            Categoría
          </label>
          <select
            id="reg-cat"
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value);
              setCourseFilter('Todos');
            }}
            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="Todos">Todas las categorías</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="reg-course" className="mb-1 block text-xs font-medium text-slate-600">
            Curso / Sala / Rol
          </label>
          <select
            id="reg-course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
          >
            <option value="Todos">Todos los cursos</option>
            {courses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-6">
          <label htmlFor="reg-search" className="mb-1 block text-xs font-medium text-slate-600">
            Buscar por nombre
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="reg-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Apellido o nombre..."
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400"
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

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        {ATTENDANCE_CODES.map((code) => (
          <span key={code}>
            <strong className="font-mono font-semibold text-slate-900">{code}</strong>{' '}
            {ATTENDANCE_META[code].label}
          </span>
        ))}
      </div>

      {/* Attendance List */}
      <div
        className={`overflow-hidden rounded-xl border bg-white ${
          isTodaySelected ? 'border-teal-300' : 'border-slate-200'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-4 py-2.5 text-xs font-medium ${
            isTodaySelected
              ? 'border-teal-100 bg-teal-50/70 text-teal-900'
              : 'border-slate-100 bg-slate-50 text-slate-600'
          }`}
        >
          <span>
            {isTodaySelected ? 'Hoy — ' : ''}
            {formatDateShort(selectedDate)}
          </span>
          <span className="tabular-nums">
            Total Viandas (C): <strong>{filteredDayTotalC}</strong> · {filteredPeople.length}{' '}
            {filteredPeople.length === 1 ? 'persona' : 'personas'}
          </span>
        </div>

        {filteredPeople.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            No se encontraron personas con ese filtro.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredPeople.map((person) => {
              const current: AttendanceCode = dayEntries[person.id] || '-';
              const monthC = monthlyCCountByPerson.get(person.id) || 0;
              return (
                <li
                  key={person.id}
                  className={`flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                    current === 'C' && isTodaySelected ? 'bg-teal-50/25' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900 sm:text-[15px]">
                      {person.name}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {person.category} · {person.course} ·{' '}
                      <span className={monthC > 0 ? 'font-medium text-teal-800' : ''}>
                        {monthC} {monthC === 1 ? 'vianda (C)' : 'viandas (C)'} en el mes
                      </span>
                      {activePassPersonIds.has(person.id) && (
                        <>
                          {' · '}
                          <span className="font-medium text-indigo-700">
                            Pase mensual activo
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div
                    className="grid grid-cols-4 gap-1.5 sm:flex sm:gap-1.5"
                    role="group"
                    aria-label={`Asistencia de ${person.name}`}
                  >
                    {ATTENDANCE_CODES.map((code) => {
                      const active = current === code;
                      const meta = ATTENDANCE_META[code];
                      return (
                        <button
                          key={code}
                          type="button"
                          aria-pressed={active}
                          title={meta.label}
                          onClick={() =>
                            onSetAttendance(
                              selectedDate,
                              person.id,
                              active && code !== '-' ? '-' : code
                            )
                          }
                          className={`flex min-h-[46px] min-w-[52px] flex-col items-center justify-center rounded-lg border text-sm font-semibold transition-colors active:scale-[0.97] cursor-pointer ${
                            active
                              ? meta.activeClass
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <span className="leading-none">{code}</span>
                          <span
                            className={`mt-0.5 text-[10px] font-medium leading-none sm:hidden ${
                              active && code !== '-' ? 'text-white/90' : 'text-slate-500'
                            }`}
                          >
                            {meta.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
