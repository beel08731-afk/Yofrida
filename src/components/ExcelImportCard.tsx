import React, { useRef, useState } from 'react';
import { Check, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { AppState } from '../types';
import {
  ParsedYofridaWorkbook,
  downloadYofridaExcelTemplate,
  parseYofridaExcelFile,
} from '../utils/excelImport';

interface ExcelImportCardProps {
  state: AppState;
  onConfirmImport: (parsed: ParsedYofridaWorkbook, mode: 'replace' | 'merge') => void;
}

export const ExcelImportCard: React.FC<ExcelImportCardProps> = ({
  state,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedYofridaWorkbook | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleFile = async (file: File) => {
    setError('');
    setSuccessMsg('');
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setError('Seleccioná un archivo Excel válido (.xlsx o .xls).');
      return;
    }
    setIsLoading(true);
    try {
      const result = await parseYofridaExcelFile(file);
      setParsed(result);
    } catch (err) {
      setParsed(null);
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer la planilla Excel. Verificá que no esté protegida.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirm = (mode: 'replace' | 'merge') => {
    if (!parsed) return;
    onConfirmImport(parsed, mode);
    setSuccessMsg(
      mode === 'replace'
        ? `Excel importado (reemplazo completo): ${parsed.people.length} personas, ${parsed.tariffsCount} tarifas, ${parsed.attendanceDates.length} días y ${parsed.payments.length} pagos.`
        : `Excel fusionado: se integraron ${parsed.people.length} personas, ${parsed.attendanceDates.length} días y ${parsed.payments.length} pagos.`
    );
    setParsed(null);
    setTimeout(() => setSuccessMsg(''), 5000);
  };

  return (
    <section className="rounded-xl border border-teal-200 bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Importar archivo Excel (.xlsx)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Lee automáticamente las hojas <strong>Tarifas y Alumnos</strong>,{' '}
              <strong>Registro Diario</strong> y <strong>Cobros y Pagos</strong> sin conexión.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => downloadYofridaExcelTemplate(state)}
          className="min-h-[40px] self-start inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Descargar Excel actual</span>
        </button>
      </div>

      {!parsed ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          className={`mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
            isDragging
              ? 'border-teal-600 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-teal-500 hover:bg-teal-50/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
            className="hidden"
          />
          <Upload className="h-6 w-6 text-teal-700" />
          <p className="mt-2 text-sm font-medium text-slate-900">
            Subí <span className="font-semibold">Control de Comedor y Viandas - Yofrida (Definitivo).xlsx</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Arrastrá el archivo acá o tocá el botón para seleccionarlo
          </p>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 min-h-[46px] inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            <span>{isLoading ? 'Leyendo planilla...' : 'Elegir archivo Excel (.xlsx)'}</span>
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-4 rounded-xl border border-teal-200 bg-teal-50/40 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">{parsed.fileName}</p>
              <p className="mt-1 text-sm text-slate-700">
                Se encontraron{' '}
                <strong className="tabular-nums">{parsed.people.length} alumnos/personal</strong>,{' '}
                <strong className="tabular-nums">{parsed.tariffsCount} tarifas</strong>,{' '}
                <strong className="tabular-nums">{parsed.attendanceDates.length} días registrados</strong> y{' '}
                <strong className="tabular-nums">{parsed.payments.length} pagos</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setParsed(null)}
              aria-label="Cancelar importación"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Alumnos / Personal</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {parsed.people.length}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Tarifas</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {parsed.tariffsCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Días registrados</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {parsed.attendanceDates.length}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Pagos</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {parsed.payments.length}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600">
            Hojas detectadas:{' '}
            {[
              parsed.tariffsSheetName ? `Tarifas/Padrón (${parsed.tariffsSheetName})` : null,
              parsed.attendanceSheetName ? `Registro (${parsed.attendanceSheetName})` : null,
              parsed.paymentsSheetName ? `Pagos (${parsed.paymentsSheetName})` : null,
            ]
              .filter(Boolean)
              .join(' · ') || parsed.sheetsFound.join(', ')}
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleConfirm('replace')}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>Reemplazar todo</span>
            </button>
            <button
              type="button"
              onClick={() => handleConfirm('merge')}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
            >
              <span>Fusionar datos</span>
            </button>
            <button
              type="button"
              onClick={() => setParsed(null)}
              className="min-h-[44px] rounded-lg px-3 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}
      {successMsg && (
        <p
          role="status"
          className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-800"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </p>
      )}
    </section>
  );
};
