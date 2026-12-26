import { AppState } from '../types';
import { buildSeedState, migrateAppState } from '../data/seed';
import { generateId } from './format';
import {
  createCloudWorkspace,
  extractRealErrorMessage,
  fetchCloudWorkspace,
  hashRecoveryCode,
  normalizeCodeForHash,
  syncFullStateToCloud,
} from './cloudSync';

export interface UserAccount {
  id: string;
  username: string;
  code: string;
  codeHash?: string;
  pendingCloudSync?: boolean;
  lastCloudSyncAt?: string;
  createdAt: string;
}

const ACCOUNTS_KEY = 'yofrida_accounts_v1';
const ACTIVE_SESSION_KEY = 'yofrida_active_account_id_v1';
const ACCOUNT_DATA_PREFIX = 'yofrida_data_v3_';

const SAFE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function generateSegment(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SAFE_CHARS[bytes[i] % SAFE_CHARS.length];
  }
  return out;
}

export function normalizeCode(raw: string): string {
  return normalizeCodeForHash(raw);
}

export function formatRecoveryCodeDisplay(raw: string): string {
  const clean = normalizeCode(raw);
  if (clean.startsWith('YOF') && clean.length === 15) {
    return `YOF-${clean.slice(3, 7)}-${clean.slice(7, 11)}-${clean.slice(11, 15)}`;
  }
  if (clean.startsWith('YOF') && clean.length === 11) {
    return `YOF-${clean.slice(3, 7)}-${clean.slice(7, 11)}`;
  }
  return raw.trim().toUpperCase();
}

export function generateRecoveryCode(existingAccounts: UserAccount[]): string {
  const used = new Set(existingAccounts.map((a) => normalizeCode(a.code)));
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `YOF-${generateSegment(4)}-${generateSegment(4)}-${generateSegment(4)}`;
    if (!used.has(normalizeCode(candidate))) {
      return candidate;
    }
  }
  return `YOF-${generateSegment(4)}-${generateSegment(4)}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

export function isOfflineOrNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg = extractRealErrorMessage(error).toLowerCase();
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'network-request-failed' ||
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('tiempo de espera agotado') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline')
  );
}

export function loadAccounts(): UserAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAccounts(accounts: UserAccount[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota issues
  }
}

export function upsertLocalAccount(account: UserAccount): UserAccount[] {
  const accounts = loadAccounts();
  const normCode = normalizeCode(account.code);
  const idx = accounts.findIndex(
    (a) => a.id === account.id || normalizeCode(a.code) === normCode
  );
  let next: UserAccount[];
  if (idx >= 0) {
    next = accounts.map((a, i) => (i === idx ? { ...a, ...account } : a));
  } else {
    next = [...accounts, account];
  }
  saveAccounts(next);
  return next;
}

export function getActiveAccount(): UserAccount | null {
  try {
    const activeId = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!activeId) return null;
    const accounts = loadAccounts();
    return accounts.find((a) => a.id === activeId) || null;
  } catch {
    return null;
  }
}

export function setActiveAccountId(accountId: string | null): void {
  try {
    if (accountId) {
      localStorage.setItem(ACTIVE_SESSION_KEY, accountId);
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

export type CreateAccountResult =
  | { ok: true; account: UserAccount; synced: boolean; cloudError?: string }
  | { ok: false; error: string };

export async function createAccountCloud(
  usernameInput: string
): Promise<CreateAccountResult> {
  const username = usernameInput.trim();
  if (username.length < 2) {
    return { ok: false, error: 'Elegí un nombre de usuario de al menos 2 caracteres.' };
  }
  if (username.length > 36) {
    return { ok: false, error: 'El nombre de usuario debe tener como máximo 36 caracteres.' };
  }

  const accounts = loadAccounts();
  const duplicate = accounts.some(
    (a) => a.username.toLowerCase() === username.toLowerCase()
  );
  if (duplicate) {
    return {
      ok: false,
      error: 'Ya existe un usuario con ese nombre en este dispositivo. Usá tu código para ingresar.',
    };
  }

  const code = generateRecoveryCode(accounts);
  const codeHash = await hashRecoveryCode(code);
  const initialState = buildSeedState();

  let synced = false;
  let cloudError: string | undefined;
  try {
    await createCloudWorkspace(codeHash, username, initialState);
    synced = true;
  } catch (error) {
    cloudError = extractRealErrorMessage(error);
    console.error('Error creating cloud workspace:', cloudError, error);
    if (!isOfflineOrNetworkError(error)) {
      return {
        ok: false,
        error: `No pudimos guardar tu cuenta en la nube: ${cloudError}`,
      };
    }
  }

  const account: UserAccount = {
    id: generateId('usr'),
    username,
    code,
    codeHash,
    pendingCloudSync: !synced,
    lastCloudSyncAt: synced ? new Date().toISOString() : undefined,
    createdAt: new Date().toISOString(),
  };

  saveAccounts([...accounts, account]);
  saveAccountAppState(account.id, initialState);

  return { ok: true, account, synced, cloudError };
}

export type LoginAccountResult =
  | {
      ok: true;
      account: UserAccount;
      state: AppState;
      source: 'cloud' | 'migrated' | 'offline';
      cloudError?: string;
    }
  | { ok: false; error: string };

export async function loginWithCodeCloud(
  codeInput: string,
  usernameInput?: string
): Promise<LoginAccountResult> {
  const cleanCode = normalizeCode(codeInput);
  if (cleanCode.length < 6) {
    return { ok: false, error: 'Ingresá tu código de recuperación completo.' };
  }

  const displayCode = formatRecoveryCodeDisplay(cleanCode);
  const trimmedUsername = (usernameInput || '').trim();
  const codeHash = await hashRecoveryCode(cleanCode);
  const localAccounts = loadAccounts();
  const localMatch = localAccounts.find((a) => normalizeCode(a.code) === cleanCode) || null;

  try {
    const cloud = await fetchCloudWorkspace(codeHash);

    if (cloud) {
      if (
        trimmedUsername.length > 0 &&
        cloud.username.toLowerCase() !== trimmedUsername.toLowerCase()
      ) {
        return {
          ok: false,
          error: 'El nombre de usuario no coincide con ese código de acceso.',
        };
      }

      const account: UserAccount = {
        id: localMatch ? localMatch.id : generateId('usr'),
        username: cloud.username,
        code: localMatch ? formatRecoveryCodeDisplay(localMatch.code) : displayCode,
        codeHash,
        pendingCloudSync: false,
        lastCloudSyncAt: new Date().toISOString(),
        createdAt: localMatch ? localMatch.createdAt : new Date().toISOString(),
      };

      upsertLocalAccount(account);
      saveAccountAppState(account.id, cloud.state);
      setActiveAccountId(account.id);

      return { ok: true, account, state: cloud.state, source: 'cloud' };
    }

    // Not found in cloud: if it exists locally on this device (legacy pre-cloud account), migrate it up!
    if (localMatch) {
      if (
        trimmedUsername.length > 0 &&
        localMatch.username.toLowerCase() !== trimmedUsername.toLowerCase()
      ) {
        return {
          ok: false,
          error: 'El nombre de usuario no coincide con ese código de acceso.',
        };
      }

      const localState = loadAccountAppState(localMatch.id);
      await syncFullStateToCloud(codeHash, localMatch.username, localState);

      const migratedAccount: UserAccount = {
        ...localMatch,
        code: formatRecoveryCodeDisplay(localMatch.code),
        codeHash,
        pendingCloudSync: false,
        lastCloudSyncAt: new Date().toISOString(),
      };
      upsertLocalAccount(migratedAccount);
      setActiveAccountId(migratedAccount.id);

      return { ok: true, account: migratedAccount, state: localState, source: 'migrated' };
    }

    return {
      ok: false,
      error: `No encontramos ninguna cuenta con el código ${displayCode} en la nube. Verificá que el código sea correcto y que la cuenta ya se haya sincronizado desde el dispositivo original.`,
    };
  } catch (error) {
    const realError = extractRealErrorMessage(error);
    if (isOfflineOrNetworkError(error)) {
      if (localMatch) {
        if (
          trimmedUsername.length > 0 &&
          localMatch.username.toLowerCase() !== trimmedUsername.toLowerCase()
        ) {
          return {
            ok: false,
            error: 'El nombre de usuario no coincide con ese código de acceso.',
          };
        }
        const offlineAccount: UserAccount = {
          ...localMatch,
          codeHash,
          pendingCloudSync: true,
        };
        upsertLocalAccount(offlineAccount);
        setActiveAccountId(offlineAccount.id);
        return {
          ok: true,
          account: offlineAccount,
          state: loadAccountAppState(offlineAccount.id),
          source: 'offline',
          cloudError: realError,
        };
      }
      return {
        ok: false,
        error: `No pudimos conectarnos a la nube para verificar ${displayCode}. Detalle: ${realError}`,
      };
    }

    console.error('Error logging in with recovery code:', realError, error);
    return {
      ok: false,
      error: `Error al buscar el código ${displayCode} en la nube: ${realError}`,
    };
  }
}

export function loadAccountAppState(accountId: string): AppState {
  try {
    const raw = localStorage.getItem(`${ACCOUNT_DATA_PREFIX}${accountId}`);
    if (!raw) return buildSeedState();
    return migrateAppState(JSON.parse(raw));
  } catch {
    return buildSeedState();
  }
}

export function saveAccountAppState(accountId: string, state: AppState): void {
  try {
    localStorage.setItem(`${ACCOUNT_DATA_PREFIX}${accountId}`, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
