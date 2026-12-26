import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  ClipboardCheck,
  Copy,
  CreditCard,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppState,
  AttendanceCode,
  Payment,
  PaymentMethod,
  Person,
  TabId,
  TariffsMap,
} from './types';
import {
  UserAccount,
  formatRecoveryCodeDisplay,
  getActiveAccount,
  isOfflineOrNetworkError,
  loadAccountAppState,
  saveAccountAppState,
  setActiveAccountId,
  upsertLocalAccount,
} from './utils/auth';
import {
  extractRealErrorMessage,
  fetchCloudWorkspace,
  hashRecoveryCode,
  syncAttendanceDay,
  syncFullStateToCloud,
  syncPaymentDelete,
  syncPaymentUpsert,
  syncPersonDelete,
  syncPersonUpsert,
  syncWorkspaceMeta,
} from './utils/cloudSync';
import { testConnection } from './lib/firebase';
import {
  ParsedYofridaWorkbook,
  applyExcelImport,
} from './utils/excelImport';
import { buildSeedState } from './data/seed';
import { getTodayISO } from './utils/format';
import { YofridaMark } from './components/YofridaMark';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CloudStatusBadge, CloudSyncStatus } from './components/CloudStatusBadge';
import { ThemeToggle } from './components/ThemeToggle';
import { WelcomeAuthScreen } from './components/WelcomeAuthScreen';
import { CierreDiarioTab } from './components/tabs/CierreDiarioTab';
import { RegistroDiarioTab } from './components/tabs/RegistroDiarioTab';
import { CobrosPagosTab } from './components/tabs/CobrosPagosTab';
import { CuentaCorrienteTab } from './components/tabs/CuentaCorrienteTab';
import { FamiliaTab } from './components/tabs/FamiliaTab';
import { TarifasAlumnosTab } from './components/tabs/TarifasAlumnosTab';

interface NavItem {
  id: TabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'config', label: 'Tarifas y alumnos', shortLabel: 'Tarifas', icon: Settings },
  { id: 'registro', label: 'Registro', shortLabel: 'Registro', icon: ClipboardCheck },
  { id: 'cobros', label: 'Cobros y pagos', shortLabel: 'Cobros', icon: CreditCard },
  { id: 'cuenta', label: 'Cuenta corriente', shortLabel: 'Cuenta', icon: Wallet },
  { id: 'familia', label: 'Resumen familiar', shortLabel: 'Familia', icon: Users },
  { id: 'cierre', label: 'Cierre diario', shortLabel: 'Cierre', icon: BarChart3 },
];

export default function App() {
  const [account, setAccount] = useState<UserAccount | null>(() => getActiveAccount());
  const [state, setState] = useState<AppState>(() => {
    const active = getActiveAccount();
    return active ? loadAccountAppState(active.id) : buildSeedState();
  });
  const [activeTab, setActiveTab] = useState<TabId>('config');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(() => {
    const active = getActiveAccount();
    if (!active) return 'idle';
    return active.pendingCloudSync ? 'offline' : 'idle';
  });
  const [cloudError, setCloudError] = useState<string | null>(null);

  const stateRef = useRef<AppState>(state);
  const accountRef = useRef<UserAccount | null>(account);
  const codeHashRef = useRef<string | null>(account?.codeHash || null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    if (account) {
      saveAccountAppState(account.id, state);
    }
  }, [account, state]);

  const markSyncedAccount = useCallback((base: UserAccount, hash: string) => {
    const updated: UserAccount = {
      ...base,
      code: formatRecoveryCodeDisplay(base.code),
      codeHash: hash,
      pendingCloudSync: false,
      lastCloudSyncAt: new Date().toISOString(),
    };
    upsertLocalAccount(updated);
    accountRef.current = updated;
    setAccount(updated);
    setCloudStatus('synced');
    setCloudError(null);
    return updated;
  }, []);

  const markUnsyncedAccount = useCallback((base: UserAccount | null, err: unknown) => {
    const realError = extractRealErrorMessage(err);
    const offline = isOfflineOrNetworkError(err);
    if (base) {
      const updated: UserAccount = { ...base, pendingCloudSync: true };
      upsertLocalAccount(updated);
      accountRef.current = updated;
      setAccount(updated);
    }
    setCloudStatus(offline ? 'offline' : 'error');
    setCloudError(realError);
    console.error('Cloud sync failed:', realError, err);
    return { realError, offline };
  }, []);

  const hasAnyData = (s: AppState): boolean =>
    s.people.length > 0 ||
    s.payments.length > 0 ||
    Object.keys(s.attendance || {}).length > 0;

  // Always verify on app open (and reconnect) that this account & its data exist in the cloud
  const verifyAndUploadCurrentAccount = useCallback(
    async (target: UserAccount) => {
      setCloudStatus('syncing');
      setCloudError(null);
      try {
        const hash = await hashRecoveryCode(target.code);
        codeHashRef.current = hash;

        const cloud = await fetchCloudWorkspace(hash);
        const localState = stateRef.current;

        if (!cloud) {
          // Account does NOT exist in the cloud yet: upload code & all local data automatically!
          await syncFullStateToCloud(hash, target.username, localState);
          markSyncedAccount(target, hash);
          return;
        }

        // If local had pending offline changes OR cloud is empty while local has real data, push local up
        if (target.pendingCloudSync || (!hasAnyData(cloud.state) && hasAnyData(localState))) {
          await syncFullStateToCloud(hash, target.username, localState);
        }

        markSyncedAccount({ ...target, username: cloud.username || target.username }, hash);
      } catch (err) {
        markUnsyncedAccount(target, err);
      }
    },
    [markSyncedAccount, markUnsyncedAccount]
  );

  useEffect(() => {
    if (!account) {
      codeHashRef.current = null;
      setCloudStatus('idle');
      setCloudError(null);
      return;
    }

    verifyAndUploadCurrentAccount(account);

    const handleOnline = () => {
      if (accountRef.current) {
        verifyAndUploadCurrentAccount(accountRef.current);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
    // Only re-run automatically when switching accounts (not on every metadata save)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id]);

  const getCodeHash = useCallback(async (): Promise<string | null> => {
    const active = accountRef.current;
    if (!active) return null;
    if (codeHashRef.current) return codeHashRef.current;
    const hash = await hashRecoveryCode(active.code);
    codeHashRef.current = hash;
    return hash;
  }, []);

  const runCloudTask = useCallback(
    (task: () => Promise<void>) => {
      setCloudStatus('syncing');
      task()
        .then(() => {
          const active = accountRef.current;
          const hash = codeHashRef.current;
          if (active && hash) {
            markSyncedAccount(active, hash);
          } else {
            setCloudStatus('synced');
            setCloudError(null);
          }
        })
        .catch((err) => {
          markUnsyncedAccount(accountRef.current, err);
        });
    },
    [markSyncedAccount, markUnsyncedAccount]
  );

  const handleManualSync = async () => {
    const active = accountRef.current;
    if (!active || isSyncingNow) return;
    setIsSyncingNow(true);
    setSyncMessage(null);
    setCloudStatus('syncing');
    setCloudError(null);
    try {
      const hash = await getCodeHash();
      if (!hash) return;

      if (active.pendingCloudSync) {
        await syncFullStateToCloud(hash, active.username, stateRef.current, {
          replacePeople: true,
          replaceAttendance: true,
          replacePayments: true,
        });
        markSyncedAccount(active, hash);
        setSyncMessage('Cuenta y datos subidos correctamente a la nube.');
        return;
      }

      const cloud = await fetchCloudWorkspace(hash);
      if (cloud) {
        if (!hasAnyData(cloud.state) && hasAnyData(stateRef.current)) {
          await syncFullStateToCloud(hash, active.username, stateRef.current);
          markSyncedAccount({ ...active, username: cloud.username }, hash);
          setSyncMessage('Datos locales subidos a la nube.');
        } else {
          setState(cloud.state);
          stateRef.current = cloud.state;
          saveAccountAppState(active.id, cloud.state);
          markSyncedAccount({ ...active, username: cloud.username }, hash);
          setSyncMessage('Datos actualizados desde la nube.');
        }
      } else {
        await syncFullStateToCloud(hash, active.username, stateRef.current);
        markSyncedAccount(active, hash);
        setSyncMessage('Cuenta y respaldo subidos a la nube.');
      }
    } catch (err) {
      const { realError, offline } = markUnsyncedAccount(active, err);
      setSyncMessage(
        offline
          ? `Sin conexión. Detalle: ${realError}`
          : `Error al sincronizar: ${realError}`
      );
    } finally {
      setIsSyncingNow(false);
    }
  };

  const handleAuthenticated = (
    nextAccount: UserAccount,
    initialState?: AppState,
    cloudInfo?: { synced: boolean; error?: string }
  ) => {
    const loadedState = initialState || loadAccountAppState(nextAccount.id);
    setState(loadedState);
    stateRef.current = loadedState;
    codeHashRef.current = nextAccount.codeHash || null;
    accountRef.current = nextAccount;
    setAccount(nextAccount);
    setActiveTab('config');
    setSyncMessage(null);
    if (cloudInfo) {
      setCloudStatus(cloudInfo.synced ? 'synced' : 'offline');
      setCloudError(cloudInfo.error || null);
    } else {
      setCloudStatus(nextAccount.pendingCloudSync ? 'offline' : 'idle');
      setCloudError(null);
    }
  };

  const handleLogout = () => {
    setActiveAccountId(null);
    setAccount(null);
    accountRef.current = null;
    codeHashRef.current = null;
    setShowAccountModal(false);
    setCopiedCode(false);
    setSyncMessage(null);
    setCloudStatus('idle');
    setCloudError(null);
  };

  const handleCopyAccountCode = async () => {
    if (!account) return;
    try {
      await navigator.clipboard.writeText(account.code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = account.code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSetAttendance = (
    dateISO: string,
    personId: string,
    code: AttendanceCode
  ) => {
    const prev = stateRef.current;
    const dayMap = { ...(prev.attendance[dateISO] || {}) };
    if (code === '-') {
      delete dayMap[personId];
    } else {
      dayMap[personId] = code;
    }
    const nextState: AppState = {
      ...prev,
      attendance: {
        ...prev.attendance,
        [dateISO]: dayMap,
      },
    };
    stateRef.current = nextState;
    setState(nextState);
    runCloudTask(async () => {
      const hash = await getCodeHash();
      if (hash) await syncAttendanceDay(hash, dateISO, dayMap);
    });
  };

  const handleAddPayment = (payment: Payment) => {
    setState((prev) => ({
      ...prev,
      payments: [...prev.payments, payment],
    }));
    runCloudTask(async () => {
      const hash = await getCodeHash();
      if (hash) await syncPaymentUpsert(hash, payment);
    });
  };

  const handleDeletePayment = (paymentId: string) => {
    setState((prev) => ({
      ...prev,
      payments: prev.payments.filter((p) => p.id !== paymentId),
    }));
    runCloudTask(async () => {
      const hash = await getCodeHash();
      if (hash) await syncPaymentDelete(hash, paymentId);
    });
  };

  const handleSetDebtMethod = (personId: string, method: PaymentMethod) => {
    const nextState: AppState = {
      ...stateRef.current,
      debtMethodByPerson: {
        ...stateRef.current.debtMethodByPerson,
        [personId]: method,
      },
    };
    setState(nextState);
    if (account) {
      runCloudTask(async () => {
        const hash = await getCodeHash();
        if (hash) await syncWorkspaceMeta(hash, nextState, account.username);
      });
    }
  };

  const handleUpdateTariffs = (tariffs: TariffsMap) => {
    const nextState: AppState = { ...stateRef.current, tariffs };
    setState(nextState);
    if (account) {
      runCloudTask(async () => {
        const hash = await getCodeHash();
        if (hash) await syncWorkspaceMeta(hash, nextState, account.username);
      });
    }
  };

  const handleUpdateCycleLabel = (cycleLabel: string) => {
    const nextState: AppState = { ...stateRef.current, cycleLabel };
    setState(nextState);
    if (account) {
      runCloudTask(async () => {
        const hash = await getCodeHash();
        if (hash) await syncWorkspaceMeta(hash, nextState, account.username);
      });
    }
  };

  const handleAddPerson = (person: Person) => {
    setState((prev) => ({ ...prev, people: [...prev.people, person] }));
    runCloudTask(async () => {
      const hash = await getCodeHash();
      if (hash) await syncPersonUpsert(hash, person);
    });
  };

  const handleUpdatePerson = (updated: Person) => {
    setState((prev) => ({
      ...prev,
      people: prev.people.map((p) => (p.id === updated.id ? updated : p)),
    }));
    runCloudTask(async () => {
      const hash = await getCodeHash();
      if (hash) await syncPersonUpsert(hash, updated);
    });
  };

  const handleDeletePerson = (personId: string) => {
    setState((prev) => ({
      ...prev,
      people: prev.people.filter((p) => p.id !== personId),
    }));
    runCloudTask(async () => {
      const hash = await getCodeHash();
      if (hash) await syncPersonDelete(hash, personId);
    });
  };

  const handleImportExcelWorkbook = (
    parsed: ParsedYofridaWorkbook,
    mode: 'replace' | 'merge'
  ) => {
    const nextState = applyExcelImport(stateRef.current, parsed, mode);
    setState(nextState);
    // Jump selectedDate to the most recent recorded date from the imported Excel if available
    if (parsed.attendanceDates.length > 0) {
      setSelectedDate(parsed.attendanceDates[parsed.attendanceDates.length - 1]);
    }
    if (account) {
      runCloudTask(async () => {
        const hash = await getCodeHash();
        if (hash) {
          await syncFullStateToCloud(hash, account.username, nextState, {
            replacePeople: mode === 'replace',
            replaceAttendance: mode === 'replace',
            replacePayments: mode === 'replace',
          });
        }
      });
    }
  };

  const handleImportState = (nextState: AppState) => {
    setState(nextState);
    if (account) {
      runCloudTask(async () => {
        const hash = await getCodeHash();
        if (hash) {
          await syncFullStateToCloud(hash, account.username, nextState, {
            replacePeople: true,
            replaceAttendance: true,
            replacePayments: true,
          });
        }
      });
    }
  };

  const handleResetCycleMovements = () => {
    const nextState: AppState = {
      ...stateRef.current,
      attendance: {},
      payments: [],
      debtMethodByPerson: {},
    };
    setState(nextState);
    if (account) {
      runCloudTask(async () => {
        const hash = await getCodeHash();
        if (hash) {
          await syncFullStateToCloud(hash, account.username, nextState, {
            replaceAttendance: true,
            replacePayments: true,
          });
        }
      });
    }
  };

  if (!account) {
    return <WelcomeAuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <YofridaMark size={34} className="shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-slate-900">
              Yofrida
            </p>
            <p className="truncate text-xs text-slate-500">Escuela Nueva</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    active ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-slate-100 p-4">
          <PWAInstallButton />
          <ThemeToggle fullWidth />
          <CloudStatusBadge
            status={cloudStatus}
            lastSyncedAt={account.lastCloudSyncAt}
            errorText={cloudError}
            onClick={() => {
              setSyncMessage(null);
              setShowAccountModal(true);
            }}
          />

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <p className="truncate text-xs font-semibold text-slate-900">
              {account.username}
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSyncMessage(null);
                  setShowAccountModal(true);
                }}
                className="flex-1 inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Mi código</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Offline + Nube · {state.people.length} registros
          </p>
        </div>
      </aside>

      {/* Mobile Compact Top Bar */}
      <header className="no-print sticky top-0 z-30 flex h-[52px] items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <YofridaMark size={28} className="shrink-0" />
          <span className="truncate text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Yofrida
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton compact />
          <CloudStatusBadge
            compact
            status={cloudStatus}
            lastSyncedAt={account.lastCloudSyncAt}
            errorText={cloudError}
            onClick={() => {
              setSyncMessage(null);
              setShowAccountModal(true);
            }}
          />
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => {
              setSyncMessage(null);
              setShowAccountModal(true);
            }}
            aria-label="Ver cuenta y código de recuperación"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-teal-700" />
            <span className="max-w-[72px] truncate">{account.username}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
          <OfflineIndicator />

          {(cloudStatus === 'error' || (cloudStatus === 'offline' && account.pendingCloudSync)) && (
            <div
              role="alert"
              className={`no-print mb-4 flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
                cloudStatus === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold">
                    {cloudStatus === 'error'
                      ? 'No se pudo guardar tu cuenta en la nube.'
                      : 'Cuenta pendiente de subirse a la nube.'}
                  </p>
                  {cloudError && (
                    <p className="mt-0.5 break-words opacity-90">{cloudError}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isSyncingNow}
                onClick={handleManualSync}
                className="self-start sm:self-auto shrink-0 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-current/25 bg-white/80 px-3 text-xs font-semibold hover:bg-white cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncingNow ? 'animate-spin' : ''}`} />
                <span>{isSyncingNow ? 'Reintentando...' : 'Reintentar'}</span>
              </button>
            </div>
          )}

          {activeTab === 'config' && (
            <TarifasAlumnosTab
              state={state}
              onUpdateTariffs={handleUpdateTariffs}
              onUpdateCycleLabel={handleUpdateCycleLabel}
              onAddPerson={handleAddPerson}
              onUpdatePerson={handleUpdatePerson}
              onDeletePerson={handleDeletePerson}
              onImportExcelWorkbook={handleImportExcelWorkbook}
              onImportState={handleImportState}
              onResetCycleMovements={handleResetCycleMovements}
            />
          )}

          {activeTab === 'registro' && (
            <RegistroDiarioTab
              state={state}
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              onSetAttendance={handleSetAttendance}
            />
          )}

          {activeTab === 'cobros' && (
            <CobrosPagosTab
              state={state}
              selectedDate={selectedDate}
              onAddPayment={handleAddPayment}
              onDeletePayment={handleDeletePayment}
            />
          )}

          {activeTab === 'cuenta' && (
            <CuentaCorrienteTab
              state={state}
              onSetDebtMethod={handleSetDebtMethod}
            />
          )}

          {activeTab === 'familia' && <FamiliaTab state={state} />}

          {activeTab === 'cierre' && (
            <CierreDiarioTab
              state={state}
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Navegación inferior"
        className="no-print fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-sm pb-safe lg:hidden"
      >
        <div className="grid h-16 grid-cols-6 items-stretch">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 px-0.5 transition-colors cursor-pointer ${
                  active ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-5 w-5 shrink-0 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span
                  className={`text-[10px] leading-tight tracking-tight whitespace-nowrap ${
                    active ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Account & Recovery Code Modal */}
      {showAccountModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="account-modal-title" className="text-base font-bold text-slate-900">
                  Mi cuenta
                </h2>
                <p className="text-sm text-slate-600">{account.username}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                aria-label="Cerrar ventana"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-center">
              <p className="text-xs font-medium text-teal-800">
                Código para entrar desde cualquier dispositivo
              </p>
              <p className="mt-1.5 select-all font-mono text-xl font-semibold tracking-wider text-teal-950 tabular-nums">
                {account.code}
              </p>
            </div>

            <div className="mt-3 space-y-2">
              <CloudStatusBadge
                status={cloudStatus}
                lastSyncedAt={account.lastCloudSyncAt}
                errorText={cloudError}
              />
              {cloudError && (cloudStatus === 'error' || cloudStatus === 'offline') && (
                <p className="break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <strong>Error real:</strong> {cloudError}
                </p>
              )}
              {syncMessage && (
                <p className="break-words rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {syncMessage}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleCopyAccountCode}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                {copiedCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedCode ? 'Código copiado' : 'Copiar código'}</span>
              </button>
              <button
                type="button"
                disabled={isSyncingNow}
                onClick={handleManualSync}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${isSyncingNow ? 'animate-spin' : ''}`} />
                <span>{isSyncingNow ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 text-sm font-medium text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
