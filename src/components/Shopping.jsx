import { useState } from 'react';
import { api } from '../lib/api.js';
import { Avatar } from './Avatar.jsx';

export function Shopping({ data, me, byId, act, householdId }) {
  const [text, setText] = useState('');
  const pending = data.items.filter((i) => !i.done);
  const done = data.items
    .filter((i) => i.done)
    .sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''));

  // "Leche, pan, huevos" apunta tres cosas de una vez
  const add = (e) => {
    e.preventDefault();
    const names = [...new Set(text.split(',').map((t) => t.trim().slice(0, 80)).filter(Boolean))].slice(0, 20);
    if (!names.length) return;
    setText('');
    const now = Date.now();
    const temps = names.map((name, i) => ({
      id: `tmp-${now}-${i}`, name, note: null, done: false, added_by: me,
      created_at: new Date(now + i).toISOString(),
    }));
    act(
      async () => {
        for (const name of names) await api.addItem(householdId, name, null, me);
      },
      (d) => ({ ...d, items: [...d.items, ...temps] }),
    );
  };

  const toggle = (item) =>
    act(
      () => api.setItemDone(item.id, !item.done, me),
      (d) => ({
        ...d,
        items: d.items.map((i) =>
          i.id === item.id ? { ...i, done: !item.done, done_by: me, done_at: new Date().toISOString() } : i,
        ),
      }),
    );

  const remove = (item) =>
    act(
      () => api.deleteItem(item.id),
      (d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }),
    );

  const clear = () =>
    act(
      () => api.clearDone(householdId),
      (d) => ({ ...d, items: d.items.filter((i) => !i.done) }),
    );

  return (
    <section>
      <form className="add-row" onSubmit={add}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Leche, pan, huevos…"
          maxLength={200}
          enterKeyHint="done"
          aria-label="Añadir a la lista"
        />
        <button className="btn primary" aria-label="Añadir">
          +
        </button>
      </form>

      {pending.length === 0 && done.length === 0 && (
        <p className="empty">La lista está vacía. Apunta lo primero que falte.</p>
      )}
      {pending.length === 0 && done.length > 0 && <p className="empty">Todo comprado.</p>}

      <ul className="list">
        {pending.map((i) => (
          <Item key={i.id} item={i} byId={byId} onToggle={toggle} onRemove={remove} />
        ))}
      </ul>

      {done.length > 0 && (
        <>
          <div className="section-head">
            <h2>Comprado ({done.length})</h2>
            <button className="btn ghost small" onClick={clear}>
              Vaciar
            </button>
          </div>
          <ul className="list done">
            {done.map((i) => (
              <Item key={i.id} item={i} byId={byId} onToggle={toggle} onRemove={remove} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Item({ item, byId, onToggle, onRemove }) {
  const who = byId[item.done ? item.done_by : item.added_by];
  return (
    <li className={item.done ? 'item is-done' : 'item'}>
      <button
        className="check"
        role="checkbox"
        aria-checked={item.done}
        aria-label={item.done ? `Devolver ${item.name} a la lista` : `Marcar ${item.name} como comprado`}
        onClick={() => onToggle(item)}
      >
        {item.done && '✓'}
      </button>
      <div className="item-text" onClick={() => onToggle(item)}>
        <span className="item-name">{item.name}</span>
        {item.note && <span className="item-meta">{item.note}</span>}
      </div>
      <Avatar member={who} size={24} />
      <button className="icon-btn" aria-label={`Quitar ${item.name}`} onClick={() => onRemove(item)}>
        ×
      </button>
    </li>
  );
}
