import {
  AccountStatus,
  AppState,
  Categoria,
  DailyClosingSummary,
  PaymentConcept,
  PaymentMethod,
  Person,
  PersonLedger,
  TariffsMap,
} from '../types';

export function getUnitPrice(
  category: Categoria,
  concept: PaymentConcept,
  method: PaymentMethod,
  tariffs: TariffsMap
): number {
  const row = tariffs[category];
  if (!row) return 0;
  if (concept === 'Pase Mensual') {
    return method === 'Efectivo' ? row.passCash : row.passTransfer;
  }
  return method === 'Efectivo' ? row.ticketCash : row.ticketTransfer;
}

export function computeSuggestedPaymentAmount(
  category: Categoria,
  concept: PaymentConcept,
  method: PaymentMethod,
  quantity: number,
  tariffs: TariffsMap
): number {
  const unit = getUnitPrice(category, concept, method, tariffs);
  return Math.round(unit * Math.max(1, quantity || 1));
}

export function computePersonLedger(
  person: Person,
  state: AppState,
  monthFilter?: string // optional 'YYYY-MM'
): PersonLedger {
  const consumedDatesC: string[] = [];
  let takeawayL = 0;
  let absentA = 0;

  for (const [dateISO, dayMap] of Object.entries(state.attendance)) {
    if (monthFilter && !dateISO.startsWith(monthFilter)) continue;
    const code = dayMap?.[person.id];
    if (code === 'C') consumedDatesC.push(dateISO);
    else if (code === 'L') takeawayL += 1;
    else if (code === 'A') absentA += 1;
  }

  consumedDatesC.sort((a, b) => a.localeCompare(b));
  const consumedC = consumedDatesC.length;

  let paidTicketsQty = 0;
  let paidPassesCount = 0;
  let totalPaidAmount = 0;
  const passMonths = new Set<string>();

  for (const p of state.payments) {
    if (p.personId !== person.id) continue;
    if (monthFilter && !p.date.startsWith(monthFilter)) continue;
    totalPaidAmount += p.amount;
    if (p.concept === 'Pase Mensual') {
      paidPassesCount += Math.max(1, p.quantity || 1);
      if (/^\d{4}-\d{2}/.test(p.date)) {
        passMonths.add(p.date.slice(0, 7));
      }
    } else {
      paidTicketsQty += Math.max(1, p.quantity || 1);
    }
  }

  // A Pase Mensual only benefits the student during the specific month it was paid
  const coveredInSelectedMonth = monthFilter ? passMonths.has(monthFilter) : false;
  const uncoveredConsumedC = monthFilter
    ? coveredInSelectedMonth
      ? 0
      : consumedC
    : consumedDatesC.filter((d) => !passMonths.has(d.slice(0, 7))).length;

  const hasMonthlyPass = monthFilter
    ? coveredInSelectedMonth
    : paidPassesCount > 0 && uncoveredConsumedC === 0 && paidTicketsQty === 0;
  const modality: PersonLedger['modality'] =
    paidPassesCount > 0 ? 'Pase Mensual' : 'Ticket / Fiado';

  const debtMethod: PaymentMethod = state.debtMethodByPerson?.[person.id] || 'Efectivo';
  const unitPriceSelected = getUnitPrice(
    person.category,
    'Ticket Diario',
    debtMethod,
    state.tariffs
  );

  let unitsDiff = 0;
  let owedUnits = 0;
  let creditUnits = 0;
  let netBalance = 0;
  let status: AccountStatus = 'Sin Consumos';

  if (coveredInSelectedMonth || (hasMonthlyPass && !monthFilter)) {
    unitsDiff = 0;
    owedUnits = 0;
    creditUnits = 0;
    netBalance = 0;
    status = 'Al Día';
  } else {
    unitsDiff = paidTicketsQty - uncoveredConsumedC; // positive = prepaid credit, negative = owed
    if (consumedC === 0 && paidTicketsQty === 0 && paidPassesCount === 0) {
      status = 'Sin Consumos';
    } else if (unitsDiff < 0) {
      owedUnits = Math.abs(unitsDiff);
      netBalance = -owedUnits * unitPriceSelected;
      status = 'Pendiente';
    } else if (unitsDiff > 0) {
      creditUnits = unitsDiff;
      netBalance = creditUnits * unitPriceSelected;
      status = `A Favor (${creditUnits})`;
    } else {
      status = 'Al Día';
    }
  }

  return {
    person,
    modality,
    hasMonthlyPass,
    consumedC,
    consumedDatesC,
    takeawayL,
    absentA,
    paidTicketsQty,
    paidPassesCount,
    totalPaidAmount,
    unitsDiff,
    owedUnits,
    creditUnits,
    debtMethod,
    unitPriceSelected,
    netBalance,
    debtAmount: netBalance < 0 ? Math.abs(netBalance) : 0,
    creditAmount: netBalance > 0 ? netBalance : 0,
    status,
  };
}

export function computeAllLedgers(
  state: AppState,
  monthFilter?: string
): PersonLedger[] {
  return state.people.map((p) => computePersonLedger(p, state, monthFilter));
}

export function computeDailyClosing(
  dateISO: string,
  state: AppState
): DailyClosingSummary {
  const dayMap = state.attendance[dateISO] || {};
  let viandasDayC = 0;
  let takeawayDayL = 0;
  let absentDayA = 0;

  for (const code of Object.values(dayMap)) {
    if (code === 'C') viandasDayC += 1;
    else if (code === 'L') takeawayDayL += 1;
    else if (code === 'A') absentDayA += 1;
  }

  let cashDay = 0;
  let transferDay = 0;
  let cashDayCount = 0;
  let transferDayCount = 0;

  for (const p of state.payments) {
    if (p.date !== dateISO) continue;
    if (p.method === 'Efectivo') {
      cashDay += p.amount;
      cashDayCount += 1;
    } else {
      transferDay += p.amount;
      transferDayCount += 1;
    }
  }

  const monthKey = dateISO.slice(0, 7);
  let monthViandasC = 0;
  for (const [d, m] of Object.entries(state.attendance)) {
    if (!d.startsWith(monthKey)) continue;
    for (const code of Object.values(m || {})) {
      if (code === 'C') monthViandasC += 1;
    }
  }

  let monthTicketsPaidQty = 0;
  let monthPassesPaidCount = 0;
  let monthPassesPaidTotal = 0;
  let monthTotalCollected = 0;

  for (const p of state.payments) {
    if (!p.date.startsWith(monthKey)) continue;
    monthTotalCollected += p.amount;
    if (p.concept === 'Pase Mensual') {
      monthPassesPaidCount += Math.max(1, p.quantity || 1);
      monthPassesPaidTotal += p.amount;
    } else {
      monthTicketsPaidQty += Math.max(1, p.quantity || 1);
    }
  }

  const monthLedgers = computeAllLedgers(state, monthKey);
  let totalDebtPending = 0;
  let debtorsCount = 0;
  for (const l of monthLedgers) {
    if (l.debtAmount > 0) {
      totalDebtPending += l.debtAmount;
      debtorsCount += 1;
    }
  }

  return {
    date: dateISO,
    viandasDayC,
    takeawayDayL,
    absentDayA,
    cashDay,
    transferDay,
    cashDayCount,
    transferDayCount,
    totalDay: cashDay + transferDay,
    monthKey,
    monthViandasC,
    monthTicketsPaidQty,
    monthPassesPaidCount,
    monthPassesPaidTotal,
    monthTotalCollected,
    totalDebtPending,
    debtorsCount,
  };
}

export function getRecordedDates(state: AppState, includeDate?: string): string[] {
  const set = new Set<string>();
  for (const [d, map] of Object.entries(state.attendance)) {
    if (Object.values(map || {}).some((v) => v && v !== '-')) {
      set.add(d);
    }
  }
  for (const p of state.payments) {
    if (p.date) set.add(p.date);
  }
  if (includeDate) set.add(includeDate);
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function getCoursesForCategory(people: Person[], category: string): string[] {
  const set = new Set<string>();
  for (const p of people) {
    if (category === 'Todos' || p.category === category) {
      if (p.course) set.add(p.course);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es-AR'));
}

export function getAvailableMonths(state: AppState, includeDate?: string): string[] {
  const set = new Set<string>();
  for (const d of Object.keys(state.attendance)) {
    if (/^\d{4}-\d{2}/.test(d)) set.add(d.slice(0, 7));
  }
  for (const p of state.payments) {
    if (/^\d{4}-\d{2}/.test(p.date)) set.add(p.date.slice(0, 7));
  }
  if (includeDate && /^\d{4}-\d{2}/.test(includeDate)) set.add(includeDate.slice(0, 7));
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}
