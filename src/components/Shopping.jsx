import { useState } from 'react';
import { api } from '../lib/api.js';

export function Shopping({ data, me, byId, act, householdId }) {
  const [text, setText] = useState('');
  const pending = data.items.filter((i) => !i.done);
  const done = data.items
    .filter((i) => i.done)
    .sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''));

  // "Leche, 2 bricks" -> nombre "Leche", nota "2 bricks"
  const add = (e) => {
    e.preventDefault();
    const raw = text.trim();
    if (!raw) return;
    const [first, ...rest] = raw.split(',');
    const name = first.trim().slice(0, 80);
    const note = rest.join(',').trim().slice(0, 120);
    if (!name) return;
    setText('');
    const temp = {
      id: `tmp-${Date.now()}`, name, note: note || null, done: false, added_by: me,
      created_at: new Date().toISOString(),
    };
    act(
      () => api.addItem(householdId, name, note, me),
      (d) => ({ ...d, items: [...d.items, temp] }),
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
          placeholder="Añadir… (p. ej. Leche, 2 bricks)"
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
  const who = item.done ? byId[item.done_by]?.name : byId[item.added_by]?.name;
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
        {(item.note || who) && (
          <span className="item-meta">{[item.note, who].filter(Boolean).join(' · ')}</span>
        )}
      </div>
      <button className="icon-btn" aria-label={`Quitar ${item.name}`} onClick={() => onRemove(item)}>
        ×
      </button>
    </li>
  );
}
