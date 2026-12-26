import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AppState,
  AttendanceCode,
  AttendanceMap,
  DEFAULT_TARIFFS,
  Payment,
  PaymentMethod,
  Person,
  TariffsMap,
} from '../types';
import { normalizeAttendanceCode, normalizeCategoria } from '../data/seed';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Strips whitespace (including non-breaking/zero-width spaces), dashes,
 * underscores, and non-alphanumeric chars, and converts to uppercase.
 */
export function normalizeCodeForHash(raw: string): string {
  return String(raw || '')
    .replace(/[\s\u00A0\u200B-\u200D\uFEFF\-_–—]+/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Pure-JS SHA-256 fallback for browsers/WebViews where crypto.subtle is unavailable.
 * Produces the exact same 64-character lowercase hex digest as Web Crypto SHA-256.
 */
function sha256Fallback(asciiInput: string): string {
  const utf8 = unescape(encodeURIComponent(asciiInput));
  const msgLen = utf8.length;
  const words: number[] = [];
  for (let i = 0; i < msgLen; i++) {
    words[i >> 2] = (words[i >> 2] || 0) | ((utf8.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8));
  }
  words[msgLen >> 2] = (words[msgLen >> 2] || 0) | (0x80 << (24 - (msgLen % 4) * 8));
  words[(((msgLen + 8) >> 6) + 1) * 16 - 1] = msgLen * 8;

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));
  const W = new Array<number>(64);

  for (let i = 0; i < words.length; i += 16) {
    for (let t = 0; t < 16; t++) W[t] = words[i + t] || 0;
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => (v >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

export async function hashRecoveryCode(rawCode: string): Promise<string> {
  const normalized = normalizeCodeForHash(rawCode);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const data = new TextEncoder().encode(normalized);
      const digest = await crypto.subtle.digest('SHA-256', data);
      const bytes = Array.from(new Uint8Array(digest));
      return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback below if Web Crypto rejects in a restricted WebView
    }
  }
  return sha256Fallback(normalized);
}

/**
 * Extracts a clean, user-visible error message from raw Firebase errors
 * or JSON-wrapped errors returned by handleFirestoreError.
 */
export function extractRealErrorMessage(error: unknown): string {
  if (!error) return 'Error desconocido.';
  const rawMessage = error instanceof Error ? error.message : String(error);

  // Unwrap JSON produced by handleFirestoreError
  if (rawMessage.startsWith('{') && rawMessage.includes('"error"')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: string; operationType?: string };
      if (parsed.error) {
        return parsed.operationType
          ? `${parsed.error} (${parsed.operationType})`
          : parsed.error;
      }
    } catch {
      // fall through
    }
  }

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  if (code && !rawMessage.includes(code)) {
    return `${rawMessage} [${code}]`;
  }
  return rawMessage;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`Tiempo de espera agotado al ${label} (sin respuesta del servidor).`);
      (err as { code?: string }).code = 'deadline-exceeded';
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function sanitizeTariffs(t: TariffsMap): TariffsMap {
  const row = (r: TariffsMap['Jardín']) => ({
    ticketCash: Math.min(10000000, Math.max(0, Math.round(Number(r?.ticketCash) || 0))),
    ticketTransfer: Math.min(10000000, Math.max(0, Math.round(Number(r?.ticketTransfer) || 0))),
    passCash: Math.min(10000000, Math.max(0, Math.round(Number(r?.passCash) || 0))),
    passTransfer: Math.min(10000000, Math.max(0, Math.round(Number(r?.passTransfer) || 0))),
  });
  return {
    Jardín: row(t['Jardín'] || DEFAULT_TARIFFS['Jardín']),
    Primaria: row(t['Primaria'] || DEFAULT_TARIFFS['Primaria']),
    Secundaria: row(t['Secundaria'] || DEFAULT_TARIFFS['Secundaria']),
    Personal: row(t['Personal'] || DEFAULT_TARIFFS['Personal']),
  };
}

function sanitizeSafeId(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (VALID_ID_RE.test(cleaned)) return cleaned;
  return cleaned.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `id_${Date.now().toString(36)}`;
}

function sanitizePersonPayload(person: Person) {
  const id = sanitizeSafeId(person.id);
  return {
    id,
    category: normalizeCategoria(person.category),
    course: (String(person.course || '').trim() || 'General').slice(0, 80),
    name: (String(person.name || '').trim() || 'Sin nombre').slice(0, 120),
    updatedAt: serverTimestamp(),
  };
}

function sanitizePaymentPayload(payment: Payment) {
  const id = sanitizeSafeId(payment.id);
  const personId = sanitizeSafeId(payment.personId);
  const payload: Record<string, unknown> = {
    id,
    date: payment.date,
    personId,
    category: normalizeCategoria(payment.category),
    course: String(payment.course || '').trim().slice(0, 80),
    personName: (String(payment.personName || '').trim() || 'Sin nombre').slice(0, 120),
    concept: payment.concept === 'Pase Mensual' ? 'Pase Mensual' : 'Ticket Diario',
    quantity: Math.min(500, Math.max(1, Math.round(Number(payment.quantity) || 1))),
    method: payment.method === 'Transferencia' ? 'Transferencia' : 'Efectivo',
    amount: Math.min(100000000, Math.max(0, Math.round(Number(payment.amount) || 0))),
    updatedAt: serverTimestamp(),
  };
  if (payment.note && payment.note.trim()) {
    payload.note = payment.note.trim().slice(0, 240);
  }
  return payload;
}

export async function createCloudWorkspace(
  codeHash: string,
  username: string,
  initialState: AppState
): Promise<void> {
  const path = `workspaces/${codeHash}`;
  const cleanName = username.trim().slice(0, 36);
  const safeName = cleanName.length >= 2 ? cleanName : `${cleanName || 'U'} `.padEnd(2, 'X').slice(0, 36);
  const payload: Record<string, unknown> = {
    codeHash,
    username: safeName,
    cycleLabel: (String(initialState.cycleLabel || '').trim() || `Ciclo ${new Date().getFullYear()}`).slice(0, 60),
    tariffs: sanitizeTariffs(initialState.tariffs),
    debtMethodByPerson: initialState.debtMethodByPerson || {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (initialState.monthLabel && String(initialState.monthLabel).trim()) {
    payload.monthLabel = String(initialState.monthLabel).trim().slice(0, 30);
  }
  try {
    await withTimeout(
      setDoc(doc(db, 'workspaces', codeHash), payload),
      15000,
      'guardar la cuenta en la nube'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface CloudWorkspaceResult {
  username: string;
  state: AppState;
}

export async function fetchCloudWorkspace(
  codeHash: string
): Promise<CloudWorkspaceResult | null> {
  const wsPath = `workspaces/${codeHash}`;
  try {
    const wsSnap = await withTimeout(
      getDocFromServer(doc(db, 'workspaces', codeHash)),
      15000,
      'buscar la cuenta en la nube'
    );
    if (!wsSnap.exists()) {
      return null;
    }
    const data = wsSnap.data();

    const [peopleSnap, attSnap, paySnap] = await withTimeout(
      Promise.all([
        getDocsFromServer(query(collection(db, 'workspaces', codeHash, 'people'), limit(1000))),
        getDocsFromServer(query(collection(db, 'workspaces', codeHash, 'attendance'), limit(1000))),
        getDocsFromServer(query(collection(db, 'workspaces', codeHash, 'payments'), limit(1000))),
      ]),
      20000,
      'descargar los datos desde la nube'
    );

    const people: Person[] = peopleSnap.docs.map((d) => {
      const p = d.data();
      return {
        id: String(p.id || d.id),
        category: normalizeCategoria(p.category),
        course: String(p.course || ''),
        name: String(p.name || ''),
      };
    });

    const attendance: AttendanceMap = {};
    attSnap.docs.forEach((d) => {
      const a = d.data();
      const dateISO = String(a.date || d.id);
      const rawMarks = (a.marks || {}) as Record<string, unknown>;
      const dayMarks: Record<string, AttendanceCode> = {};
      for (const [pid, val] of Object.entries(rawMarks)) {
        const code = normalizeAttendanceCode(val);
        if (code && code !== '-') {
          dayMarks[pid] = code;
        }
      }
      if (Object.keys(dayMarks).length > 0) {
        attendance[dateISO] = dayMarks;
      }
    });

    const payments: Payment[] = paySnap.docs.map((d) => {
      const p = d.data();
      return {
        id: String(p.id || d.id),
        date: String(p.date || ''),
        personId: String(p.personId || ''),
        category: normalizeCategoria(p.category),
        course: String(p.course || ''),
        personName: String(p.personName || ''),
        concept: p.concept === 'Pase Mensual' ? 'Pase Mensual' : 'Ticket Diario',
        quantity: Math.max(1, Number(p.quantity) || 1),
        method: p.method === 'Transferencia' ? 'Transferencia' : 'Efectivo',
        amount: Math.max(0, Number(p.amount) || 0),
        note: typeof p.note === 'string' ? p.note : undefined,
      };
    });

    const state: AppState = {
      version: 2,
      cycleLabel: String(data.cycleLabel || `Ciclo ${new Date().getFullYear()}`),
      monthLabel: typeof data.monthLabel === 'string' ? data.monthLabel : undefined,
      tariffs: sanitizeTariffs((data.tariffs as TariffsMap) || DEFAULT_TARIFFS),
      people,
      attendance,
      payments,
      debtMethodByPerson:
        data.debtMethodByPerson && typeof data.debtMethodByPerson === 'object'
          ? (data.debtMethodByPerson as Record<string, PaymentMethod>)
          : {},
    };

    return {
      username: String(data.username || 'Usuario'),
      state,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }
}

export async function syncWorkspaceMeta(
  codeHash: string,
  state: AppState,
  username: string
): Promise<void> {
  const path = `workspaces/${codeHash}`;
  const cleanName = username.trim().slice(0, 36);
  const safeName = cleanName.length >= 2 ? cleanName : `${cleanName || 'U'} `.padEnd(2, 'X').slice(0, 36);
  const patch: Record<string, unknown> = {
    username: safeName,
    cycleLabel: (String(state.cycleLabel || '').trim() || `Ciclo ${new Date().getFullYear()}`).slice(0, 60),
    tariffs: sanitizeTariffs(state.tariffs),
    debtMethodByPerson: state.debtMethodByPerson || {},
    updatedAt: serverTimestamp(),
  };
  if (state.monthLabel && String(state.monthLabel).trim()) {
    patch.monthLabel = String(state.monthLabel).trim().slice(0, 30);
  }
  try {
    await withTimeout(
      updateDoc(doc(db, 'workspaces', codeHash), patch),
      15000,
      'actualizar la configuración en la nube'
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    // If parent workspace was missing on the server, create it transparently
    if (msg.includes('no document to update') || msg.includes('not-found')) {
      await createCloudWorkspace(codeHash, username, state);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncPersonUpsert(codeHash: string, person: Person): Promise<void> {
  const payload = sanitizePersonPayload(person);
  const path = `workspaces/${codeHash}/people/${payload.id}`;
  try {
    await withTimeout(
      setDoc(doc(db, 'workspaces', codeHash, 'people', payload.id), payload),
      15000,
      'guardar el alumno en la nube'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPersonDelete(codeHash: string, personId: string): Promise<void> {
  const safeId = sanitizeSafeId(personId);
  const path = `workspaces/${codeHash}/people/${safeId}`;
  try {
    await withTimeout(
      deleteDoc(doc(db, 'workspaces', codeHash, 'people', safeId)),
      15000,
      'eliminar el alumno en la nube'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncAttendanceDay(
  codeHash: string,
  dateISO: string,
  marks: Record<string, AttendanceCode>
): Promise<void> {
  if (!VALID_DATE_RE.test(dateISO)) return;
  const path = `workspaces/${codeHash}/attendance/${dateISO}`;
  const cleanMarks: Record<string, AttendanceCode> = {};
  for (const [pid, code] of Object.entries(marks)) {
    if (code && code !== '-') cleanMarks[pid] = code;
  }
  try {
    if (Object.keys(cleanMarks).length === 0) {
      await withTimeout(
        deleteDoc(doc(db, 'workspaces', codeHash, 'attendance', dateISO)),
        15000,
        'borrar la asistencia del día en la nube'
      );
    } else {
      await withTimeout(
        setDoc(doc(db, 'workspaces', codeHash, 'attendance', dateISO), {
          date: dateISO,
          marks: cleanMarks,
          updatedAt: serverTimestamp(),
        }),
        15000,
        'guardar la asistencia en la nube'
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPaymentUpsert(codeHash: string, payment: Payment): Promise<void> {
  if (!VALID_DATE_RE.test(payment.date)) return;
  const payload = sanitizePaymentPayload(payment);
  const path = `workspaces/${codeHash}/payments/${String(payload.id)}`;
  try {
    await withTimeout(
      setDoc(doc(db, 'workspaces', codeHash, 'payments', String(payload.id)), payload),
      15000,
      'guardar el pago en la nube'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPaymentDelete(codeHash: string, paymentId: string): Promise<void> {
  const safeId = sanitizeSafeId(paymentId);
  const path = `workspaces/${codeHash}/payments/${safeId}`;
  try {
    await withTimeout(
      deleteDoc(doc(db, 'workspaces', codeHash, 'payments', safeId)),
      15000,
      'eliminar el pago en la nube'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncFullStateToCloud(
  codeHash: string,
  username: string,
  state: AppState,
  options?: { replacePeople?: boolean; replaceAttendance?: boolean; replacePayments?: boolean }
): Promise<void> {
  const wsRef = doc(db, 'workspaces', codeHash);
  try {
    // Always verify live server existence first (Master Gate)
    const wsSnap = await withTimeout(
      getDocFromServer(wsRef),
      15000,
      'verificar la cuenta en la nube'
    );
    if (!wsSnap.exists()) {
      await createCloudWorkspace(codeHash, username, state);
    } else {
      await syncWorkspaceMeta(codeHash, state, username);
    }

    type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
    const ops: BatchOp[] = [];

    if (options?.replacePeople) {
      const existing = await getDocsFromServer(
        query(collection(db, 'workspaces', codeHash, 'people'), limit(1000))
      );
      const keepIds = new Set(state.people.map((p) => sanitizeSafeId(p.id)));
      existing.docs.forEach((d) => {
        if (!keepIds.has(d.id)) ops.push((b) => b.delete(d.ref));
      });
    }
    if (options?.replaceAttendance) {
      const existing = await getDocsFromServer(
        query(collection(db, 'workspaces', codeHash, 'attendance'), limit(1000))
      );
      const keepDates = new Set(
        Object.entries(state.attendance)
          .filter(([d, m]) => VALID_DATE_RE.test(d) && Object.keys(m || {}).length > 0)
          .map(([d]) => d)
      );
      existing.docs.forEach((d) => {
        if (!keepDates.has(d.id)) ops.push((b) => b.delete(d.ref));
      });
    }
    if (options?.replacePayments) {
      const existing = await getDocsFromServer(
        query(collection(db, 'workspaces', codeHash, 'payments'), limit(1000))
      );
      const keepIds = new Set(state.payments.map((p) => sanitizeSafeId(p.id)));
      existing.docs.forEach((d) => {
        if (!keepIds.has(d.id)) ops.push((b) => b.delete(d.ref));
      });
    }

    for (const person of state.people) {
      const payload = sanitizePersonPayload(person);
      const ref = doc(db, 'workspaces', codeHash, 'people', payload.id);
      ops.push((b) => b.set(ref, payload));
    }
    for (const [dateISO, marks] of Object.entries(state.attendance)) {
      if (!VALID_DATE_RE.test(dateISO)) continue;
      const cleanMarks: Record<string, AttendanceCode> = {};
      for (const [pid, code] of Object.entries(marks || {})) {
        if (code && code !== '-') cleanMarks[pid] = code;
      }
      if (Object.keys(cleanMarks).length === 0) continue;
      const ref = doc(db, 'workspaces', codeHash, 'attendance', dateISO);
      ops.push((b) =>
        b.set(ref, {
          date: dateISO,
          marks: cleanMarks,
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const pay of state.payments) {
      if (!VALID_DATE_RE.test(pay.date)) continue;
      const payload = sanitizePaymentPayload(pay);
      const ref = doc(db, 'workspaces', codeHash, 'payments', String(payload.id));
      ops.push((b) => b.set(ref, payload));
    }

    // Commit in safe chunks of 400 operations (Firestore batch cap is 500)
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        op(batch);
      }
      await withTimeout(batch.commit(), 25000, 'subir los registros a la nube');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${codeHash}`);
  }
}
