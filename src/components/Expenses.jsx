import { useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { computeBalances, formatMoney, parseMoney, settleUp, splitEqually } from '../lib/money.js';
import { Sheet } from './Sheet.jsx';
import { Avatar } from './Avatar.jsx';

const todayIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const dayLabel = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

export function Expenses({ data, me, byId, act, householdId }) {
  const [view, setView] = useState('gastos');
  const [editing, setEditing] = useState(null); // null | 'new' | gasto

  const balances = useMemo(() => computeBalances(data.members, data.expenses), [data]);
  const payments = useMemo(() => settleUp(balances), [balances]);
  const real = data.expenses.filter((e) => e.kind !== 'settlement');
  const total = real.reduce((a, e) => a + e.amount_cents, 0);
  const myShare = real.reduce((a, e) => a + (e.shares.find((s) => s.member_id === me)?.share_cents ?? 0), 0);
  const mine = balances[me] ?? 0;

  const settle = (p) => {
    const text = `¿Registrar que ${byId[p.from]?.name} ha pagado ${formatMoney(p.cents)} a ${byId[p.to]?.name}?`;
    if (!confirm(text)) return;
    act(() =>
      api.saveExpense({
        household_id: householdId,
        title: 'Pago',
        amount_cents: p.cents,
        paid_by: p.from,
        spent_on: todayIso(),
        kind: 'settlement',
        shares: [{ member_id: p.to, share_cents: p.cents }],
      }),
    );
  };

  return (
    <section>
      <div className="summary">
        <div>
          <span className="label">Tu saldo</span>
          <strong className={mine > 0 ? 'pos' : mine < 0 ? 'neg' : ''}>{formatMoney(mine, { sign: true })}</strong>
          <span className="hint">{mine > 0 ? 'te deben' : mine < 0 ? 'debes' : 'en paz'}</span>
        </div>
        <div>
          <span className="label">Gastado en total</span>
          <strong>{formatMoney(total)}</strong>
          <span className="hint">tu parte: {formatMoney(myShare)}</span>
        </div>
      </div>

      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={view === 'gastos'} onClick={() => setView('gastos')}>
          Gastos
        </button>
        <button role="tab" aria-selected={view === 'saldos'} onClick={() => setView('saldos')}>
          Saldos
        </button>
      </div>

      {view === 'gastos' && (
        <>
          {data.expenses.length === 0 && <p className="empty">Aún no hay gastos. Apunta el primero.</p>}
          <ul className="list">
            {data.expenses.map((e) => {
              const isPay = e.kind === 'settlement';
              const share = e.shares.find((s) => s.member_id === me)?.share_cents ?? 0;
              return (
                <li key={e.id} className="expense" onClick={() => setEditing(e)}>
                  <Avatar member={byId[e.paid_by]} size={32} />
                  <div className="item-text">
                    <span className="item-name">
                      {isPay ? `${byId[e.paid_by]?.name} → ${byId[e.shares[0]?.member_id]?.name}` : e.title}
                    </span>
                    <span className="item-meta">
                      {isPay ? 'Pago' : `Pagó ${byId[e.paid_by]?.name}`} · {dayLabel(e.spent_on)}
                    </span>
                  </div>
                  <div className="amount">
                    <strong>{formatMoney(e.amount_cents)}</strong>
                    {!isPay && <span className="item-meta">tu parte {formatMoney(share)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {view === 'saldos' && (
        <>
          <ul className="list">
            {data.members
              .filter((m) => m.active || balances[m.id])
              .map((m) => {
                const b = balances[m.id] ?? 0;
                return (
                  <li key={m.id} className="balance">
                    <Avatar member={byId[m.id]} size={32} />
                    <span className="item-name grow">
                      {m.name}
                      {m.id === me && <span className="you"> (tú)</span>}
                    </span>
                    <strong className={b > 0 ? 'pos' : b < 0 ? 'neg' : ''}>{formatMoney(b, { sign: true })}</strong>
                  </li>
                );
              })}
          </ul>
          <div className="section-head">
            <h2>Para quedar en paz</h2>
          </div>
          {payments.length === 0 ? (
            <p className="empty">Nadie debe nada.</p>
          ) : (
            <ul className="list">
              {payments.map((p) => (
                <li key={`${p.from}-${p.to}`} className="payment">
                  <div className="item-text">
                    <span className="item-name">
                      {byId[p.from]?.name} → {byId[p.to]?.name}
                    </span>
                    <span className="item-meta">{formatMoney(p.cents)}</span>
                  </div>
                  <button className="btn small" onClick={() => settle(p)}>
                    Ya pagado
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <button className="fab" onClick={() => setEditing('new')} aria-label="Añadir gasto">
        + Gasto
      </button>

      {editing && (
        <ExpenseForm
          expense={editing === 'new' ? null : editing}
          members={data.members}
          me={me}
          byId={byId}
          onClose={() => setEditing(null)}
          onSave={async (e) => {
            if (await act(() => api.saveExpense({ ...e, household_id: householdId }))) setEditing(null);
          }}
          onDelete={async (e) => {
            if (!confirm('¿Borrar este gasto?')) return;
            if (await act(() => api.deleteExpense(e.id))) setEditing(null);
          }}
        />
      )}
    </section>
  );
}

const centsToText = (c) => (c / 100).toFixed(2).replace('.', ',');

function ExpenseForm({ expense, members, me, byId, onClose, onSave, onDelete }) {
  const isPay = expense?.kind === 'settlement';
  // Quien ya no vive en el piso solo aparece si estaba en este gasto
  const people = members.filter(
    (m) => m.active || expense?.paid_by === m.id || expense?.shares.some((s) => s.member_id === m.id),
  );
  const startShares = expense?.shares ?? [];
  const startIds = expense ? startShares.map((s) => s.member_id) : people.map((m) => m.id);
  const wasEqual =
    !expense ||
    JSON.stringify(splitEqually(expense.amount_cents, people.filter((m) => startIds.includes(m.id)).map((m) => m.id))
      .map((s) => s.share_cents).sort()) === JSON.stringify(startShares.map((s) => s.share_cents).sort());

  const [title, setTitle] = useState(expense?.title ?? '');
  const [amount, setAmount] = useState(expense ? centsToText(expense.amount_cents) : '');
  const [paidBy, setPaidBy] = useState(expense?.paid_by ?? me);
  const [date, setDate] = useState(expense?.spent_on ?? todayIso());
  const [selected, setSelected] = useState(() => new Set(startIds));
  const [mode, setMode] = useState(wasEqual ? 'equal' : 'custom');
  const [custom, setCustom] = useState(() =>
    Object.fromEntries(startShares.map((s) => [s.member_id, centsToText(s.share_cents)])),
  );
  const [busy, setBusy] = useState(false);

  const cents = parseMoney(amount);
  const ids = people.filter((m) => selected.has(m.id)).map((m) => m.id);

  let shares = [];
  let problem = null;
  if (!cents) problem = 'Pon un importe.';
  else if (isPay) shares = [{ member_id: startShares[0].member_id, share_cents: cents }];
  else if (!ids.length) problem = 'Elige al menos a una persona.';
  else if (mode === 'equal') shares = splitEqually(cents, ids);
  else {
    shares = ids.map((id) => ({ member_id: id, share_cents: parseMoney(custom[id] || '0') }));
    if (shares.some((s) => s.share_cents === null)) problem = 'Revisa los importes.';
    else {
      const left = cents - shares.reduce((a, s) => a + s.share_cents, 0);
      if (left > 0) problem = `Faltan ${formatMoney(left)} por repartir.`;
      if (left < 0) problem = `Sobran ${formatMoney(-left)}.`;
    }
  }
  const equalPreview = mode === 'equal' && cents && ids.length ? Object.fromEntries(shares.map((s) => [s.member_id, s.share_cents])) : {};

  const toggle = (id) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (problem || busy) return;
    setBusy(true);
    await onSave({
      id: expense?.id,
      title: isPay ? 'Pago' : title.trim(),
      amount_cents: cents,
      paid_by: paidBy,
      spent_on: date,
      kind: expense?.kind ?? 'expense',
      shares,
    });
    setBusy(false);
  };

  return (
    <Sheet title={isPay ? 'Pago' : expense ? 'Editar gasto' : 'Nuevo gasto'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {isPay ? (
          <p>
            {byId[expense.paid_by]?.name} pagó a {byId[startShares[0].member_id]?.name}.
          </p>
        ) : (
          <label>
            Concepto
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Compra, luz, wifi…" maxLength={80} required autoFocus={!expense} />
          </label>
        )}
        <div className="row">
          <label className="grow">
            Importe (€)
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0,00" required />
          </label>
          <label className="grow">
            Fecha
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
        </div>

        {!isPay && (
          <>
            <label>
              Pagó
              <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
                {people.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="section-head">
              <h2>Entre quién</h2>
              <div className="segmented mini">
                <button type="button" aria-selected={mode === 'equal'} onClick={() => setMode('equal')}>
                  A partes iguales
                </button>
                <button type="button" aria-selected={mode === 'custom'} onClick={() => {
                    // se parte del reparto a partes iguales para retocarlo
                    if (mode === 'equal' && cents && ids.length) {
                      setCustom(Object.fromEntries(splitEqually(cents, ids).map((s) => [s.member_id, centsToText(s.share_cents)])));
                    }
                    setMode('custom');
                  }}>
                  A medida
                </button>
              </div>
            </div>
            <ul className="list tight">
              {people.map((m) => (
                <li key={m.id} className="share-row">
                  <label className="check-label">
                    <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} />
                    {m.name}
                  </label>
                  {mode === 'custom' && selected.has(m.id) ? (
                    <input
                      className="share-input"
                      inputMode="decimal"
                      placeholder="0,00"
                      aria-label={`Parte de ${m.name}`}
                      value={custom[m.id] ?? ''}
                      onChange={(e) => setCustom({ ...custom, [m.id]: e.target.value })}
                    />
                  ) : (
                    <span className="item-meta">{equalPreview[m.id] != null ? formatMoney(equalPreview[m.id]) : ''}</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}

        {problem && cents ? <p className="error">{problem}</p> : null}
        <button className="btn primary big" disabled={Boolean(problem) || busy}>
          Guardar
        </button>
        {expense && (
          <button type="button" className="btn danger" onClick={() => onDelete(expense)}>
            Borrar
          </button>
        )}
      </form>
    </Sheet>
  );
}
