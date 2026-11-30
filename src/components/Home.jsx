import { useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { addDays, agenda, todayIso } from '../lib/calendar.js';
import { computeBalances, formatMoney, settleUp } from '../lib/money.js';
import { describe } from './Activity.jsx';
import { Avatar, AvatarStack } from './Avatar.jsx';

const greeting = () => {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
};
const shortDay = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

// Pantalla de inicio: un vistazo a todo el piso en tarjetas ("widgets").
export function Home({ data, me, byId, act, householdId, go }) {
  const today = todayIso();
  const [text, setText] = useState('');

  const pending = data.items.filter((i) => !i.done);
  const balances = useMemo(() => computeBalances(data.members, data.expenses), [data]);
  const mine = balances[me] ?? 0;
  const myPayments = useMemo(() => settleUp(balances).filter((p) => p.from === me || p.to === me), [balances, me]);

  const upcoming = useMemo(() => agenda(data.events, data.done, today, addDays(today, 14), null), [data, today]);
  const forMe = (it) => !it.who.length || it.who.includes(me);
  const todayMine = upcoming.filter((it) => it.date === today && forMe(it));
  const todayOthers = upcoming.filter((it) => it.date === today && !forMe(it));
  const next = upcoming.filter((it) => it.date > today).slice(0, 3);
  const left = todayMine.filter((it) => it.ev.kind === 'task' && !it.done).length;

  const add = (e) => {
    e.preventDefault();
    const [first, ...rest] = text.trim().split(',');
    const name = first.trim().slice(0, 80);
    const note = rest.join(',').trim().slice(0, 120);
    if (!name) return;
    setText('');
    act(() => api.addItem(householdId, name, note, me));
  };

  const toggle = (it) =>
    act(
      () => api.setTaskDone(householdId, it.ev.id, it.date, !it.done, me),
      (d) => ({
        ...d,
        done: it.done
          ? d.done.filter((x) => !(x.event_id === it.ev.id && x.occurs_on === it.date))
          : [...d.done, { event_id: it.ev.id, occurs_on: it.date, done_by: me }],
      }),
    );

  return (
    <section className="home">
      <div className="hello">
        <h2>
          {greeting()}, {byId[me]?.name}
        </h2>
        <p>
          {left > 0
            ? `Hoy te ${left === 1 ? 'queda 1 tarea' : `quedan ${left} tareas`}.`
            : todayMine.length
              ? 'Lo de hoy está hecho.'
              : 'Hoy no te toca nada.'}
        </p>
      </div>

      <article className="widget w-today">
        <header>
          <h3>
            <span aria-hidden="true">☀️</span> Hoy
          </h3>
          <button className="link" onClick={() => go('calendario')}>
            Calendario
          </button>
        </header>
        {todayMine.length + todayOthers.length === 0 ? (
          <p className="widget-empty">Día libre en el piso.</p>
        ) : (
          <ul className="mini-list">
            {[...todayMine, ...todayOthers].map((it) => (
              <li key={it.ev.id} className={it.done ? 'is-done' : ''}>
                {it.ev.kind === 'task' ? (
                  <button
                    className="check"
                    role="checkbox"
                    aria-checked={it.done}
                    aria-label={`${it.done ? 'Desmarcar' : 'Marcar como hecha'}: ${it.ev.title}`}
                    onClick={() => toggle(it)}
                  >
                    {it.done && '✓'}
                  </button>
                ) : (
                  <span className="event-mark" aria-hidden="true" />
                )}
                <span className="grow item-name">
                  {it.ev.title}
                  {it.ev.start_time && <span className="item-meta"> · {it.ev.start_time.slice(0, 5)}</span>}
                </span>
                {it.who.length ? <AvatarStack ids={it.who} byId={byId} /> : <span className="pill">Todos</span>}
              </li>
            ))}
          </ul>
        )}
      </article>

      <div className="widget-pair">
        <article className="widget w-shop" onClick={() => go('compra')}>
          <header>
            <h3>
              <span aria-hidden="true">🛒</span> Compra
            </h3>
          </header>
          <strong className="big">{pending.length}</strong>
          <p className="widget-sub">
            {pending.length === 0
              ? 'No falta nada'
              : pending
                  .slice(0, 3)
                  .map((i) => i.name)
                  .join(', ') + (pending.length > 3 ? '…' : '')}
          </p>
        </article>

        <article className="widget w-money" onClick={() => go('gastos')}>
          <header>
            <h3>
              <span aria-hidden="true">💶</span> Tu saldo
            </h3>
          </header>
          <strong className={`big ${mine > 0 ? 'pos' : mine < 0 ? 'neg' : ''}`}>{formatMoney(mine, { sign: true })}</strong>
          <p className="widget-sub">
            {myPayments.length === 0
              ? 'Estás en paz'
              : myPayments
                  .slice(0, 2)
                  .map((p) =>
                    p.from === me
                      ? `Debes ${formatMoney(p.cents)} a ${byId[p.to]?.name}`
                      : `${byId[p.from]?.name} te debe ${formatMoney(p.cents)}`,
                  )
                  .join(' · ')}
          </p>
        </article>
      </div>

      <form className="quick-add" onSubmit={add}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="¿Falta algo? Apúntalo aquí"
          maxLength={200}
          enterKeyHint="done"
          aria-label="Añadir a la lista de la compra"
        />
        <button className="btn primary" aria-label="Añadir a la compra">
          +
        </button>
      </form>

      <article className="widget w-next">
        <header>
          <h3>
            <span aria-hidden="true">📅</span> Lo próximo
          </h3>
        </header>
        {next.length === 0 ? (
          <p className="widget-empty">Nada apuntado para estos días.</p>
        ) : (
          <ul className="mini-list">
            {next.map((it) => (
              <li key={`${it.ev.id}-${it.date}`} onClick={() => go('calendario')}>
                <span className="date-chip">{it.date === addDays(today, 1) ? 'mañana' : shortDay(it.date)}</span>
                <span className="grow item-name">{it.ev.title}</span>
                {it.who.length ? <AvatarStack ids={it.who} byId={byId} /> : <span className="pill">Todos</span>}
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="widget w-feed">
        <header>
          <h3>
            <span aria-hidden="true">✨</span> Últimas novedades
          </h3>
          <button className="link" onClick={() => go('actividad')}>
            Ver todo
          </button>
        </header>
        <ul className="mini-list">
          {data.activity.slice(0, 4).map((a) => (
            <li key={a.id}>
              <Avatar member={byId[a.member_id]} size={24} />
              <span className="grow small">{describe(a, byId, me)}</span>
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}
