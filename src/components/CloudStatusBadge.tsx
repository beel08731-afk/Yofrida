import React from 'react';
import {
  AlertTriangle,
  CloudCheck,
  CloudOff,
  Loader2,
} from 'lucide-react';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

interface CloudStatusBadgeProps {
  status: CloudSyncStatus;
  lastSyncedAt?: string;
  errorText?: string | null;
  onClick?: () => void;
  compact?: boolean;
}

function formatSyncTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const CloudStatusBadge: React.FC<CloudStatusBadgeProps> = ({
  status,
  lastSyncedAt,
  errorText,
  onClick,
  compact = false,
}) => {
  const timeStr = formatSyncTime(lastSyncedAt);

  let icon: React.ReactNode;
  let label: string;
  let toneClass: string;

  switch (status) {
    case 'syncing':
      icon = <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />;
      label = 'Guardando en la nube...';
      toneClass = 'border-teal-200 bg-teal-50/70 text-teal-800';
      break;
    case 'synced':
      icon = <CloudCheck className="h-3.5 w-3.5 shrink-0" />;
      label = timeStr ? `En la nube · ${timeStr}` : 'Guardado en la nube';
      toneClass = 'border-emerald-200 bg-emerald-50 text-emerald-800';
      break;
    case 'offline':
      icon = <CloudOff className="h-3.5 w-3.5 shrink-0" />;
      label = 'Sin conexión (pendiente)';
      toneClass = 'border-amber-200 bg-amber-50 text-amber-800';
      break;
    case 'error':
      icon = <AlertTriangle className="h-3.5 w-3.5 shrink-0" />;
      label = 'Error al subir a la nube';
      toneClass = 'border-red-200 bg-red-50 text-red-700';
      break;
    default:
      icon = <CloudCheck className="h-3.5 w-3.5 shrink-0" />;
      label = 'Verificando nube...';
      toneClass = 'border-slate-200 bg-slate-50 text-slate-600';
      break;
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={errorText ? `${label}: ${errorText}` : label}
        aria-label={label}
        className={`inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${toneClass}`}
      >
        {icon}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={errorText || label}
      className={`flex w-full min-h-[34px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors cursor-pointer ${toneClass}`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
};
