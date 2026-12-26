export type Categoria = 'Jardín' | 'Primaria' | 'Secundaria' | 'Personal';

export type AttendanceCode = 'C' | 'L' | 'A' | '-';

export type PaymentMethod = 'Efectivo' | 'Transferencia';

export type PaymentConcept = 'Ticket Diario' | 'Pase Mensual';

export type TabId =
  | 'config'
  | 'registro'
  | 'cobros'
  | 'cuenta'
  | 'familia'
  | 'cierre';

export interface CategoryTariff {
  ticketCash: number;
  ticketTransfer: number;
  passCash: number;
  passTransfer: number;
}

export type TariffsMap = Record<Categoria, CategoryTariff>;

export interface Person {
  id: string;
  category: Categoria;
  course: string;
  name: string;
}

export type AttendanceMap = Record<string, Record<string, AttendanceCode>>;

export interface Payment {
  id: string;
  date: string; // YYYY-MM-DD
  personId: string;
  category: Categoria;
  course: string;
  personName: string;
  concept: PaymentConcept;
  quantity: number;
  method: PaymentMethod;
  amount: number;
  note?: string;
}

export interface AppState {
  version: number;
  cycleLabel: string;
  monthLabel?: string;
  tariffs: TariffsMap;
  people: Person[];
  attendance: AttendanceMap;
  payments: Payment[];
  /** Editable preferred debt payment method per person in Cuenta Corriente */
  debtMethodByPerson: Record<string, PaymentMethod>;
}

export type AccountStatus = 'Al Día' | 'Pendiente' | `A Favor (${number})` | 'Sin Consumos';

export interface PersonLedger {
  person: Person;
  modality: 'Pase Mensual' | 'Ticket / Fiado';
  hasMonthlyPass: boolean;
  consumedC: number;
  consumedDatesC: string[];
  takeawayL: number;
  absentA: number;
  paidTicketsQty: number;
  paidPassesCount: number;
  totalPaidAmount: number;
  /** Positive = viandas a favor (prepagas), Negative = viandas adeudadas (fiadas) */
  unitsDiff: number;
  /** Non-negative count of owed meals (C - paid, if > 0 and not monthly pass) */
  owedUnits: number;
  /** Non-negative count of prepaid credit meals */
  creditUnits: number;
  debtMethod: PaymentMethod;
  unitPriceSelected: number;
  /** Signed ARS value: Negative = debe, Positive = a favor, 0 = al día */
  netBalance: number;
  debtAmount: number;
  creditAmount: number;
  status: AccountStatus;
}

export interface DailyClosingSummary {
  date: string;
  viandasDayC: number;
  takeawayDayL: number;
  absentDayA: number;
  cashDay: number;
  transferDay: number;
  cashDayCount: number;
  transferDayCount: number;
  totalDay: number;
  // Monthly cumulative
  monthKey: string;
  monthViandasC: number;
  monthTicketsPaidQty: number;
  monthPassesPaidCount: number;
  monthPassesPaidTotal: number;
  monthTotalCollected: number;
  totalDebtPending: number;
  debtorsCount: number;
}

export const CATEGORIAS: Categoria[] = ['Jardín', 'Primaria', 'Secundaria', 'Personal'];

export const ATTENDANCE_CODES: AttendanceCode[] = ['C', 'L', 'A', '-'];

export const ATTENDANCE_META: Record<
  AttendanceCode,
  { code: AttendanceCode; label: string; shortLabel: string; activeClass: string }
> = {
  C: {
    code: 'C',
    label: 'Comedor (Vianda)',
    shortLabel: 'Comedor',
    activeClass: 'bg-teal-700 text-white border-teal-700 shadow-xs',
  },
  L: {
    code: 'L',
    label: 'Lleva Vianda / Lonchera',
    shortLabel: 'Lleva',
    activeClass: 'bg-sky-700 text-white border-sky-700 shadow-xs',
  },
  A: {
    code: 'A',
    label: 'Ausente',
    shortLabel: 'Ausente',
    activeClass: 'bg-slate-600 text-white border-slate-600 shadow-xs',
  },
  '-': {
    code: '-',
    label: 'Sin Servicio / Vacío',
    shortLabel: 'Vacío',
    activeClass: 'bg-slate-200 text-slate-800 border-slate-400',
  },
};

export const PAYMENT_CONCEPTS: PaymentConcept[] = ['Ticket Diario', 'Pase Mensual'];

export const DEFAULT_TARIFFS: TariffsMap = {
  Jardín: {
    ticketCash: 7100,
    ticketTransfer: 7200,
    passCash: 72000,
    passTransfer: 73700,
  },
  Primaria: {
    ticketCash: 7400,
    ticketTransfer: 7600,
    passCash: 73000,
    passTransfer: 74800,
  },
  Secundaria: {
    ticketCash: 7600,
    ticketTransfer: 7800,
    passCash: 75000,
    passTransfer: 76800,
  },
  Personal: {
    ticketCash: 7000,
    ticketTransfer: 7000,
    passCash: 0,
    passTransfer: 0,
  },
};
