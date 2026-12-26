import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppState,
  CATEGORIAS,
  Categoria,
  Person,
  TariffsMap,
} from '../../types';
import { generateId, normalizeText } from '../../utils/format';
import {
  exportCSVSummary,
  exportJSONBackup,
  validateImportedJSON,
} from '../../utils/export';
import { ParsedYofridaWorkbook } from '../../utils/excelImport';
import { ExcelImportCard } from '../ExcelImportCard';
import { CurrencyInput } from '../CurrencyInput';

interface TarifasAlumnosTabProps {
  state: AppState;
  onUpdateTariffs: (tariffs: TariffsMap) => void;
  onUpdateCycleLabel: (label: string) => void;
  onAddPerson: (person: Person) => void;
  onUpdatePerson: (person: Person) => void;
  onDeletePerson: (personId: string) => void;
  onImportExcelWorkbook: (parsed: ParsedYofridaWorkbook, mode: 'replace' | 'merge') => void;
  onImportState: (nextState: AppState) => void;
  onResetCycleMovements: () => void;
}

export const TarifasAlumnosTab: React.FC<TarifasAlumnosTabProps> = ({
  state,
  onUpdateTariffs,
  onUpdateCycleLabel,
  onAddPerson,
  onUpdatePerson,
  onDeletePerson,
  onImportExcelWorkbook,
  onImportState,
  onResetCycleMovements,
}) => {
  const [tariffDraft, setTariffDraft] = useState<TariffsMap>(state.tariffs);
  const [tariffSaved, setTariffSaved] = useState(false);

  // Roster CRUD
  const [newCategory, setNewCategory] = useState<Categoria>('Primaria');
  const [newCourse, setNewCourse] = useState('1° Verde');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Person | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);

  // Backups
  const [backupMessage, setBackupMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmResetCycle, setConfirmResetCycle] = useState(false);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTariffDraft(state.tariffs);
  }, [state.tariffs]);

  const handleTariffChange = (
    cat: Categoria,
    field: 'ticketCash' | 'ticketTransfer' | 'passCash' | 'passTransfer',
    num: number
  ) => {
    setTariffDraft((prev) => ({
      ...prev,
      [cat]: {
        ...prev[cat],
        [field]: Math.max(0, Math.round(num)),
      },
    }));
  };

  const handleSaveTariffs = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateTariffs(tariffDraft);
    setTariffSaved(true);
    setTimeout(() => setTariffSaved(false), 2200);
  };

  const handleCreatePerson = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddPerson({
      id: generateId('p'),
      category: newCategory,
      course: newCourse.trim() || (newCategory === 'Personal' ? 'Docentes' : 'General'),
      name: trimmed,
    });
    setNewName('');
  };

  const handleImportJSONFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const result = validateImportedJSON(raw);
      if (result.ok) {
        onImportState(result.state);
        setBackupMessage({
          type: 'ok',
          text: `Respaldo restaurado (${result.state.people.length} personas, ${result.state.payments.length} pagos).`,
        });
      } else {
        setBackupMessage({ type: 'err', text: result.error });
      }
      setTimeout(() => setBackupMessage(null), 4000);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const normalizeNameKey = (name: string) =>
    normalizeText(name).replace(/\s+/g, ' ');

  const duplicateInfo = useMemo(() => {
    const groups = new Map<string, Person[]>();
    for (const p of state.people) {
      const key = normalizeNameKey(p.name);
      if (!key) continue;
      const list = groups.get(key) || [];
      list.push(p);
      groups.set(key, list);
    }
    const counts = new Map<string, number>();
    const summary: { key: string; label: string; count: number }[] = [];
    for (const [key, list] of groups.entries()) {
      if (list.length > 1) {
        counts.set(key, list.length);
        summary.push({ key, label: list[0].name, count: list.length });
      }
    }
    summary.sort((a, b) => a.label.localeCompare(b.label, 'es-AR'));
    return { counts, summary };
  }, [state.people]);

  useEffect(() => {
    if (onlyDuplicates && duplicateInfo.summary.length === 0) {
      setOnlyDuplicates(false);
    }
  }, [onlyDuplicates, duplicateInfo.summary.length]);

  const newNameMatches = useMemo(() => {
    const key = normalizeNameKey(newName);
    if (!key) return [];
    return state.people.filter((p) => normalizeNameKey(p.name) === key);
  }, [state.people, newName]);

  const sortedPeople = useMemo(() => {
    return [...state.people].sort((a, b) => {
      const byCat = CATEGORIAS.indexOf(a.category) - CATEGORIAS.indexOf(b.category);
      if (byCat !== 0) return byCat;
      const byCourse = a.course.localeCompare(b.course, 'es-AR');
      if (byCourse !== 0) return byCourse;
      return a.name.localeCompare(b.name, 'es-AR');
    });
  }, [state.people]);

  const filteredPeople = useMemo(() => {
    const q = normalizeText(rosterSearch);
    return sortedPeople.filter((p) => {
      if (onlyDuplicates && !duplicateInfo.counts.has(normalizeNameKey(p.name))) {
        return false;
      }
      if (!q) return true;
      return normalizeText(`${p.name} ${p.course} ${p.category}`).includes(q);
    });
  }, [sortedPeople, rosterSearch, onlyDuplicates, duplicateInfo.counts]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Tarifas y alumnos
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Importación Excel (.xlsx), tarifas oficiales, padrón y respaldos
        </p>
      </div>

      {/* Prominent Excel .xlsx Importer */}
      <ExcelImportCard state={state} onConfirmImport={onImportExcelWorkbook} />

      {/* Official Tariffs Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tarifas Oficiales ($ ARS)
            </h2>
            <p className="text-xs text-slate-500">
              Cálculo automático en Cobros, Cuenta Corriente y Resumen Familiar
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="cycle-label" className="text-xs font-medium text-slate-600">
              Ciclo:
            </label>
            <input
              id="cycle-label"
              type="text"
              value={state.cycleLabel}
              onChange={(e) => onUpdateCycleLabel(e.target.value)}
              className="min-h-[38px] w-32 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>
        </div>

        <form onSubmit={handleSaveTariffs}>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-4 py-2.5">Categoría</th>
                  <th className="px-3 py-2.5">Ticket Ef. ($)</th>
                  <th className="px-3 py-2.5">Ticket Tr. ($)</th>
                  <th className="px-3 py-2.5">Pase Mensual Ef. ($)</th>
                  <th className="px-3 py-2.5">Pase Mensual Tr. ($)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {CATEGORIAS.map((cat) => (
                  <tr key={cat}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {cat}
                    </td>
                    {(
                      ['ticketCash', 'ticketTransfer', 'passCash', 'passTransfer'] as const
                    ).map((field) => (
                      <td key={field} className="px-3 py-2">
                        <CurrencyInput
                          ariaLabel={`${cat} ${field}`}
                          value={tariffDraft[cat][field]}
                          onChange={(nextNum) => handleTariffChange(cat, field, nextNum)}
                          maxValue={10000000}
                          className="w-full min-h-[40px] rounded-md border border-slate-300 bg-white px-2.5 font-mono text-sm font-medium text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              type="submit"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>Guardar tarifas</span>
            </button>
            {tariffSaved && (
              <span className="text-sm font-medium text-emerald-700">
                Tarifas guardadas
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Roster CRUD */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Padrón de alumnos y personal (
          {rosterSearch || onlyDuplicates
            ? `${filteredPeople.length} de ${state.people.length}`
            : state.people.length}
          )
        </h2>

        {duplicateInfo.summary.length > 0 && (
          <div
            role="alert"
            className="mt-3 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p className="min-w-0 break-words">
                <strong className="font-semibold">
                  {duplicateInfo.summary.length === 1
                    ? 'Hay 1 nombre repetido en el listado:'
                    : `Hay ${duplicateInfo.summary.length} nombres repetidos en el listado:`}
                </strong>{' '}
                {duplicateInfo.summary
                  .slice(0, 6)
                  .map((d) => `${d.label} (${d.count})`)
                  .join(', ')}
                {duplicateInfo.summary.length > 6
                  ? ` y ${duplicateInfo.summary.length - 6} más.`
                  : '.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOnlyDuplicates((prev) => !prev)}
              className="self-start sm:self-auto shrink-0 min-h-[32px] rounded-md border border-amber-300 bg-white px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 whitespace-nowrap cursor-pointer"
            >
              {onlyDuplicates ? 'Ver todos' : 'Ver solo repetidos'}
            </button>
          </div>
        )}

        <form
          onSubmit={handleCreatePerson}
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-12"
        >
          <div className="sm:col-span-3">
            <label htmlFor="new-cat" className="mb-1 block text-xs font-medium text-slate-600">
              Categoría
            </label>
            <select
              id="new-cat"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as Categoria)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="new-course" className="mb-1 block text-xs font-medium text-slate-600">
              Curso / Sala / Rol
            </label>
            <input
              id="new-course"
              type="text"
              value={newCourse}
              onChange={(e) => setNewCourse(e.target.value)}
              placeholder="Ej: 1° Verde"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="new-name" className="mb-1 block text-xs font-medium text-slate-600">
              Nombre
            </label>
            <input
              id="new-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Apellido, Nombre"
              required
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Agregar</span>
            </button>
          </div>
        </form>

        {newNameMatches.length > 0 && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              Atención: ya existe &ldquo;{newNameMatches[0].name}&rdquo; en{' '}
              {newNameMatches.map((m) => `${m.category} · ${m.course}`).join(' y ')}.
            </span>
          </p>
        )}

        {/* Always-visible search bar with magnifying glass icon directly above the table */}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="roster-search"
              type="text"
              aria-label="Buscar por nombre en el padrón"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder="Buscar por nombre, curso o categoría..."
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
            {rosterSearch && (
              <button
                type="button"
                onClick={() => setRosterSearch('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {rosterSearch && (
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap tabular-nums">
              {filteredPeople.length}{' '}
              {filteredPeople.length === 1 ? 'resultado' : 'resultados'}
            </span>
          )}
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-4 py-2.5">Categoría</th>
                <th className="px-4 py-2.5">Curso / Sala / Rol</th>
                <th className="px-4 py-2.5">Nombre</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.people.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-500">
                    Todavía no hay alumnos ni personal cargados. Subí tu archivo Excel (.xlsx) o agregalos manualmente arriba.
                  </td>
                </tr>
              ) : filteredPeople.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-500">
                    No encontramos alumnos ni personal para &ldquo;{rosterSearch}&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredPeople.map((p) => {
                const isEditing = editingId === p.id && editDraft;
                const isDeleting = confirmDeleteId === p.id;
                const dupCount = duplicateInfo.counts.get(normalizeNameKey(p.name)) || 0;
                const isDuplicate = dupCount > 1;
                const editNameMatches =
                  isEditing && editDraft
                    ? state.people.some(
                        (other) =>
                          other.id !== editDraft.id &&
                          normalizeNameKey(other.name) === normalizeNameKey(editDraft.name)
                      )
                    : false;
                return (
                  <tr
                    key={p.id}
                    className={
                      isDuplicate
                        ? 'bg-amber-50/70 hover:bg-amber-50'
                        : 'hover:bg-slate-50/70'
                    }
                  >
                    {isEditing ? (
                      <>
                        <td className="px-3 py-2">
                          <select
                            value={editDraft.category}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                category: e.target.value as Categoria,
                              })
                            }
                            className="w-full min-h-[38px] rounded-md border border-slate-300 px-2 text-sm"
                          >
                            {CATEGORIAS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={editDraft.course}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, course: e.target.value })
                            }
                            className="w-full min-h-[38px] rounded-md border border-slate-300 px-2.5 text-sm"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={editDraft.name}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, name: e.target.value })
                            }
                            className="w-full min-h-[38px] rounded-md border border-slate-300 px-2.5 text-sm"
                          />
                          {editNameMatches && (
                            <p className="mt-1 text-[11px] font-medium text-amber-800">
                              Nombre repetido en el listado
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (editDraft.name.trim()) {
                                  onUpdatePerson({
                                    ...editDraft,
                                    name: editDraft.name.trim(),
                                    course: editDraft.course.trim() || 'General',
                                  });
                                }
                                setEditingId(null);
                                setEditDraft(null);
                              }}
                              aria-label="Guardar cambios"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                setEditDraft(null);
                              }}
                              aria-label="Cancelar"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-2.5 text-slate-600">{p.category}</td>
                        <td className="px-4 py-2.5 text-slate-600">{p.course}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{p.name}</span>
                            {isDuplicate && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                Repetido ({dupCount})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeletePerson(p.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="min-h-[34px] rounded-md bg-red-600 px-2.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
                              >
                                Quitar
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
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(p.id);
                                  setEditDraft({ ...p });
                                }}
                                aria-label={`Editar ${p.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(p.id)}
                                aria-label={`Eliminar ${p.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Backups & New Cycle */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Respaldo y Ciclo Nuevo
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Todo se guarda automáticamente en este dispositivo. Exportá respaldos periódicos para mayor seguridad.
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => exportJSONBackup(state)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Exportar JSON</span>
          </button>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJSONFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            <span>Importar JSON</span>
          </button>

          <button
            type="button"
            onClick={() => exportCSVSummary(state)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Exportar CSV</span>
          </button>
        </div>

        {backupMessage && (
          <div
            className={`mt-3 rounded-lg border px-3.5 py-2 text-sm font-medium ${
              backupMessage.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {backupMessage.text}
          </div>
        )}

        <div className="mt-6 border-t border-slate-200 pt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Preparar ciclo nuevo / Limpiar movimientos
            </h3>
            <p className="text-xs text-slate-500">
              Borra asistencias y pagos manteniendo intacto el padrón y las tarifas.
            </p>
          </div>
          {confirmResetCycle ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetCycleMovements();
                  setConfirmResetCycle(false);
                  setBackupMessage({
                    type: 'ok',
                    text: 'Movimientos limpiados. Padrón y tarifas conservados.',
                  });
                  setTimeout(() => setBackupMessage(null), 3500);
                }}
                className="min-h-[42px] rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
              >
                Confirmar limpieza
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetCycle(false)}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetCycle(true)}
              className="min-h-[42px] self-start inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 text-sm font-medium text-red-700 hover:bg-red-100 sm:self-auto whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Preparar ciclo nuevo</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
