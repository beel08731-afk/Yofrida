import { AppState } from '../types';
import { buildSeedState, migrateAppState } from '../data/seed';
import { generateId } from './format';

export interface UserAccount {
  id: string;
  username: string;
  code: string;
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
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateRecoveryCode(existingAccounts: UserAccount[]): string {
  const used = new Set(existingAccounts.map((a) => normalizeCode(a.code)));
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `YOF-${generateSegment(4)}-${generateSegment(4)}`;
    if (!used.has(normalizeCode(candidate))) {
      return candidate;
    }
  }
  return `YOF-${generateSegment(4)}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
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

export function createAccount(
  usernameInput: string
): { ok: true; account: UserAccount } | { ok: false; error: string } {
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

  const account: UserAccount = {
    id: generateId('usr'),
    username,
    code: generateRecoveryCode(accounts),
    createdAt: new Date().toISOString(),
  };

  const nextAccounts = [...accounts, account];
  saveAccounts(nextAccounts);

  return { ok: true, account };
}

export function loginWithCode(
  codeInput: string,
  usernameInput?: string
): { ok: true; account: UserAccount } | { ok: false; error: string } {
  const cleanCode = normalizeCode(codeInput);
  if (!cleanCode) {
    return { ok: false, error: 'Ingresá tu código de recuperación.' };
  }
  const accounts = loadAccounts();
  const match = accounts.find((a) => normalizeCode(a.code) === cleanCode);
  if (!match) {
    return {
      ok: false,
      error: 'No encontramos ninguna cuenta con ese código en este dispositivo.',
    };
  }
  if (
    usernameInput &&
    usernameInput.trim().length > 0 &&
    match.username.toLowerCase() !== usernameInput.trim().toLowerCase()
  ) {
    return {
      ok: false,
      error: 'El nombre de usuario no coincide con ese código de acceso.',
    };
  }
  setActiveAccountId(match.id);
  return { ok: true, account: match };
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
