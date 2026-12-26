import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CloudCheck,
  Copy,
  Download,
  KeyRound,
  Loader2,
  UserPlus,
} from 'lucide-react';
import { AppState } from '../types';
import {
  UserAccount,
  createAccountCloud,
  formatRecoveryCodeDisplay,
  loadAccounts,
  loginWithCodeCloud,
  normalizeCode,
  setActiveAccountId,
} from '../utils/auth';
import { YofridaMark } from './YofridaMark';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggle } from './ThemeToggle';

interface WelcomeAuthScreenProps {
  onAuthenticated: (
    account: UserAccount,
    initialState?: AppState,
    cloudInfo?: { synced: boolean; error?: string }
  ) => void;
}

export const WelcomeAuthScreen: React.FC<WelcomeAuthScreenProps> = ({
  onAuthenticated,
}) => {
  const existingCount = loadAccounts().length;
  const [mode, setMode] = useState<'create' | 'login'>(
    existingCount > 0 ? 'login' : 'create'
  );

  // Create account flow
  const [username, setUsername] = useState('');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createdAccount, setCreatedAccount] = useState<UserAccount | null>(null);
  const [createdSynced, setCreatedSynced] = useState(true);
  const [createdCloudError, setCreatedCloudError] = useState<string | undefined>(undefined);
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);

  // Login flow
  const [loginCode, setLoginCode] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setCreateError('');
    setIsCreating(true);
    try {
      const result = await createAccountCloud(username);
      if (!result.ok) {
        setCreateError(result.error);
        return;
      }
      setCreatedAccount(result.account);
      setCreatedSynced(result.synced);
      setCreatedCloudError(result.cloudError);
      setConfirmedSaved(false);
      setCopiedCode(false);
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyCode = async () => {
    if (!createdAccount) return;
    const text = createdAccount.code;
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
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2200);
  };

  const handleDownloadCodeTxt = () => {
    if (!createdAccount) return;
    const content = [
      'YOFRIDA — COMEDOR ESCUELA NUEVA',
      'Código de recuperación de cuenta',
      '',
      `Usuario: ${createdAccount.username}`,
      `Código: ${createdAccount.code}`,
      `Fecha de creación: ${new Date(createdAccount.createdAt).toLocaleString('es-AR')}`,
      '',
      'Guardá este código en un lugar seguro para volver a ingresar desde cualquier dispositivo.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yofrida-codigo-${createdAccount.username.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleEnterSystem = () => {
    if (!createdAccount) return;
    setActiveAccountId(createdAccount.id);
    onAuthenticated(createdAccount, undefined, {
      synced: createdSynced,
      error: createdCloudError,
    });
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setLoginError('');
    const cleaned = normalizeCode(loginCode);
    const normalizedDisplay = formatRecoveryCodeDisplay(cleaned);
    setLoginCode(normalizedDisplay);
    setIsLoggingIn(true);
    try {
      const result = await loginWithCodeCloud(cleaned, loginUsername);
      if (!result.ok) {
        setLoginError(result.error);
        return;
      }
      onAuthenticated(result.account, result.state, {
        synced: result.source !== 'offline',
        error: result.cloudError,
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8 sm:py-12">
      <div className="mx-auto flex w-full max-w-md items-center justify-end gap-2">
        <PWAInstallButton compact />
        <ThemeToggle compact />
      </div>

      <main className="mx-auto w-full max-w-md py-6">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center">
            <YofridaMark size={56} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Bienvenido a Yofrida
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Sistema de comedor y viandas · Escuela Nueva
          </p>
        </div>

        {/* Recovery code confirmation state after creating account */}
        {createdAccount ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900">
              Cuenta creada para {createdAccount.username}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Guardá este código único. Con él vas a poder abrir tu cuenta desde cualquier celular o computadora.
            </p>

            <div className="mt-5 rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-center">
              <p className="text-xs font-medium text-teal-800">
                Tu código de acceso y recuperación
              </p>
              <p
                data-testid="recovery-code"
                className="mt-2 select-all font-mono text-xl font-semibold tracking-wider text-teal-950 tabular-nums sm:text-2xl"
              >
                {createdAccount.code}
              </p>
            </div>

            {createdSynced ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CloudCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Cuenta guardada en la nube. Ya podés usar este código en cualquier celular o computadora.
                </span>
              </div>
            ) : (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">
                    Todavía no se guardó en la nube (pendiente de conexión).
                  </p>
                  {createdCloudError && (
                    <p className="mt-0.5 break-words opacity-90">
                      Detalle: {createdCloudError}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                {copiedCode ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
                <span>{copiedCode ? 'Copiado' : 'Copiar código'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCodeTxt}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Guardar .txt</span>
              </button>
            </div>

            <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={confirmedSaved}
                onChange={(e) => setConfirmedSaved(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Ya guardé mi código de recuperación para no perder el acceso.</span>
            </label>

            <button
              type="button"
              disabled={!confirmedSaved}
              onClick={handleEnterSystem}
              className="mt-5 flex w-full min-h-[46px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <span>Entrar al sistema</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            {/* Segmented mode switch */}
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                disabled={isCreating || isLoggingIn}
                onClick={() => {
                  setMode('create');
                  setLoginError('');
                }}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                  mode === 'create'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="h-4 w-4" />
                <span>Crear cuenta</span>
              </button>
              <button
                type="button"
                disabled={isCreating || isLoggingIn}
                onClick={() => {
                  setMode('login');
                  setCreateError('');
                }}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="h-4 w-4" />
                <span>Tengo código</span>
              </button>
            </div>

            {mode === 'create' ? (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="welcome-username"
                    className="mb-1.5 block text-sm font-medium text-slate-800"
                  >
                    Elegí tu nombre de usuario
                  </label>
                  <input
                    id="welcome-username"
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (createError) setCreateError('');
                    }}
                    placeholder="Ej: Cocina, Laura, Administración..."
                    autoComplete="username"
                    required
                    disabled={isCreating}
                    className="w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:opacity-60"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    Al crear tu cuenta vas a recibir un código único para entrar desde cualquier dispositivo.
                  </p>
                </div>

                {createError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                  >
                    {createError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isCreating}
                  className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Creando cuenta...</span>
                    </>
                  ) : (
                    <>
                      <span>Crear cuenta y obtener código</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-code"
                    className="mb-1.5 block text-sm font-medium text-slate-800"
                  >
                    Código de recuperación
                  </label>
                  <input
                    id="login-code"
                    type="text"
                    value={loginCode}
                    onChange={(e) => {
                      const raw = e.target.value.toUpperCase().replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, '');
                      setLoginCode(raw);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="YOF-XXXX-XXXX-XXXX"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    disabled={isLoggingIn}
                    className="w-full min-h-[46px] rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-base font-medium tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:opacity-60"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">
                    Funciona desde cualquier celular o PC con tu código (también códigos anteriores).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="login-username"
                    className="mb-1.5 block text-sm font-medium text-slate-800"
                  >
                    Nombre de usuario (opcional)
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    value={loginUsername}
                    onChange={(e) => {
                      setLoginUsername(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Para confirmar tu cuenta"
                    autoComplete="username"
                    disabled={isLoggingIn}
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:opacity-60"
                  />
                </div>

                {loginError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                  >
                    {loginError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
                >
                  {isLoggingIn ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Buscando cuenta...</span>
                    </>
                  ) : (
                    <>
                      <span>Ingresar a mi cuenta</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}
          </section>
        )}
      </main>

      <footer className="mx-auto text-center text-xs text-slate-400">
        Funciona offline · Sincronización en la nube con tu código
      </footer>
    </div>
  );
};
