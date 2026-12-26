import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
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

export function normalizeCodeForHash(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function hashRecoveryCode(rawCode: string): Promise<string> {
  const normalized = normalizeCodeForHash(rawCode);
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = Array.from(new Uint8Array(digest));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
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

function sanitizePersonPayload(person: Person) {
  return {
    id: person.id,
    category: person.category,
    course: (person.course.trim() || 'General').slice(0, 80),
    name: person.name.trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  };
}

function sanitizePaymentPayload(payment: Payment) {
  const payload: Record<string, unknown> = {
    id: payment.id,
    date: payment.date,
    personId: payment.personId,
    category: payment.category,
    course: (payment.course || '').slice(0, 80),
    personName: (payment.personName.trim() || 'Sin nombre').slice(0, 120),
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
  const payload: Record<string, unknown> = {
    codeHash,
    username: cleanName,
    cycleLabel: (initialState.cycleLabel || `Ciclo ${new Date().getFullYear()}`).slice(0, 60),
    tariffs: sanitizeTariffs(initialState.tariffs),
    debtMethodByPerson: initialState.debtMethodByPerson || {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (initialState.monthLabel) {
    payload.monthLabel = initialState.monthLabel.slice(0, 30);
  }
  try {
    await setDoc(doc(db, 'workspaces', codeHash), payload);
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
    const wsSnap = await getDocFromServer(doc(db, 'workspaces', codeHash));
    if (!wsSnap.exists()) {
      return null;
    }
    const data = wsSnap.data();

    const [peopleSnap, attSnap, paySnap] = await Promise.all([
      getDocsFromServer(query(collection(db, 'workspaces', codeHash, 'people'), limit(1000))),
      getDocsFromServer(query(collection(db, 'workspaces', codeHash, 'attendance'), limit(1000))),
      getDocsFromServer(query(collection(db, 'workspaces', codeHash, 'payments'), limit(1000))),
    ]);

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
    // Re-throw with structured context for permission/unexpected errors
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, wsPath);
    }
    throw error;
  }
}

export async function syncWorkspaceMeta(
  codeHash: string,
  state: AppState,
  username: string
): Promise<void> {
  const path = `workspaces/${codeHash}`;
  const patch: Record<string, unknown> = {
    username: username.trim().slice(0, 36),
    cycleLabel: (state.cycleLabel || `Ciclo ${new Date().getFullYear()}`).slice(0, 60),
    tariffs: sanitizeTariffs(state.tariffs),
    debtMethodByPerson: state.debtMethodByPerson || {},
    updatedAt: serverTimestamp(),
  };
  if (state.monthLabel) {
    patch.monthLabel = state.monthLabel.slice(0, 30);
  }
  try {
    await updateDoc(doc(db, 'workspaces', codeHash), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncPersonUpsert(codeHash: string, person: Person): Promise<void> {
  const path = `workspaces/${codeHash}/people/${person.id}`;
  try {
    await setDoc(doc(db, 'workspaces', codeHash, 'people', person.id), sanitizePersonPayload(person));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPersonDelete(codeHash: string, personId: string): Promise<void> {
  const path = `workspaces/${codeHash}/people/${personId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', codeHash, 'people', personId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncAttendanceDay(
  codeHash: string,
  dateISO: string,
  marks: Record<string, AttendanceCode>
): Promise<void> {
  const path = `workspaces/${codeHash}/attendance/${dateISO}`;
  const cleanMarks: Record<string, AttendanceCode> = {};
  for (const [pid, code] of Object.entries(marks)) {
    if (code && code !== '-') cleanMarks[pid] = code;
  }
  try {
    if (Object.keys(cleanMarks).length === 0) {
      await deleteDoc(doc(db, 'workspaces', codeHash, 'attendance', dateISO));
    } else {
      await setDoc(doc(db, 'workspaces', codeHash, 'attendance', dateISO), {
        date: dateISO,
        marks: cleanMarks,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPaymentUpsert(codeHash: string, payment: Payment): Promise<void> {
  const path = `workspaces/${codeHash}/payments/${payment.id}`;
  try {
    await setDoc(
      doc(db, 'workspaces', codeHash, 'payments', payment.id),
      sanitizePaymentPayload(payment)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPaymentDelete(codeHash: string, paymentId: string): Promise<void> {
  const path = `workspaces/${codeHash}/payments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', codeHash, 'payments', paymentId));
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
    // Ensure parent workspace exists first (Master Gate)
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      await createCloudWorkspace(codeHash, username, state);
    } else {
      await syncWorkspaceMeta(codeHash, state, username);
    }

    type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
    const ops: BatchOp[] = [];

    if (options?.replacePeople) {
      const existing = await getDocs(query(collection(db, 'workspaces', codeHash, 'people'), limit(1000)));
      const keepIds = new Set(state.people.map((p) => p.id));
      existing.docs.forEach((d) => {
        if (!keepIds.has(d.id)) ops.push((b) => b.delete(d.ref));
      });
    }
    if (options?.replaceAttendance) {
      const existing = await getDocs(query(collection(db, 'workspaces', codeHash, 'attendance'), limit(1000)));
      const keepDates = new Set(
        Object.entries(state.attendance)
          .filter(([, m]) => Object.keys(m || {}).length > 0)
          .map(([d]) => d)
      );
      existing.docs.forEach((d) => {
        if (!keepDates.has(d.id)) ops.push((b) => b.delete(d.ref));
      });
    }
    if (options?.replacePayments) {
      const existing = await getDocs(query(collection(db, 'workspaces', codeHash, 'payments'), limit(1000)));
      const keepIds = new Set(state.payments.map((p) => p.id));
      existing.docs.forEach((d) => {
        if (!keepIds.has(d.id)) ops.push((b) => b.delete(d.ref));
      });
    }

    for (const person of state.people) {
      const ref = doc(db, 'workspaces', codeHash, 'people', person.id);
      ops.push((b) => b.set(ref, sanitizePersonPayload(person)));
    }
    for (const [dateISO, marks] of Object.entries(state.attendance)) {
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
      const ref = doc(db, 'workspaces', codeHash, 'payments', pay.id);
      ops.push((b) => b.set(ref, sanitizePaymentPayload(pay)));
    }

    // Commit in safe chunks of 400 operations (Firestore batch cap is 500)
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        op(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${codeHash}`);
  }
}
