// Todo el dinero se guarda en céntimos (enteros) para no arrastrar decimales.

export function formatMoney(cents, { sign = false } = {}) {
  const v = (Math.abs(cents) / 100).toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const s = cents < 0 ? '−' : sign && cents > 0 ? '+' : '';
  return `${s}${v} €`;
}

// "12,5" | "12.50" | "1.234,56" -> céntimos, o null si no es válido
export function parseMoney(text) {
  let t = String(text ?? '').trim().replace(/[€\s]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

// Reparte un importe a partes iguales; los céntimos sueltos van a los primeros.
export function splitEqually(amountCents, memberIds) {
  const n = memberIds.length;
  if (!n) return [];
  const base = Math.floor(amountCents / n);
  let rest = amountCents - base * n;
  return memberIds.map((member_id) => ({
    member_id,
    share_cents: base + (rest-- > 0 ? 1 : 0),
  }));
}

// Saldo de cada persona: lo que ha pagado menos lo que le toca.
// Positivo = le deben dinero; negativo = debe.
export function computeBalances(members, expenses) {
  const bal = Object.fromEntries(members.map((m) => [m.id, 0]));
  for (const e of expenses) {
    bal[e.paid_by] = (bal[e.paid_by] ?? 0) + e.amount_cents;
    for (const s of e.shares ?? []) {
      bal[s.member_id] = (bal[s.member_id] ?? 0) - s.share_cents;
    }
  }
  return bal;
}

// Pagos mínimos razonables para dejar todo a cero: el que más debe paga
// al que más le deben, y así sucesivamente.
export function settleUp(balances) {
  const debtors = [];
  const creditors = [];
  for (const [id, cents] of Object.entries(balances)) {
    if (cents < 0) debtors.push({ id, cents: -cents });
    else if (cents > 0) creditors.push({ id, cents });
  }
  const byAmount = (a, b) => b.cents - a.cents || a.id.localeCompare(b.id);
  debtors.sort(byAmount);
  creditors.sort(byAmount);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].cents, creditors[j].cents);
    out.push({ from: debtors[i].id, to: creditors[j].id, cents: pay });
    debtors[i].cents -= pay;
    creditors[j].cents -= pay;
    if (!debtors[i].cents) i++;
    if (!creditors[j].cents) j++;
  }
  return out;
}
