import { useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { absentBetween, absentOn, addDays, agenda, monthGrid, rangeLabel, REPEATS, repeatOf, todayIso } from '../lib/calendar.js';
import { Sheet } from './Sheet.jsx';
import { AvatarStack } from './Avatar.jsx';

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const noon = (iso) => new Date(`${iso}T12:00:00`);
const dayTitle = (iso) => {
  const t = todayIso();
  if (iso === t) return 'Hoy';
  if (iso === addDays(t, 1)) return 'Mañana';
  return noon(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
};

export function Calendar({ data, me, byId, act, householdId }) {
  const today = todayIso();
  const [view, setView] = useState('mes');
  const [mineOnly, setMineOnly] = useState(false);
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [editing, setEditing] = useState(null); // null | { ev } | { date } | { absence }

  const grid = useMemo(() => monthGrid(month.y, month.m), [month]);
  const [from, to] = view === 'mes' ? [grid[0], grid[grid.length - 1]] : [today, addDays(today, 30)];
  const items = useMemo(
    () => agenda(data.events, data.done, from, to, mineOnly ? me : null),
    [data.events, data.done, from, to, mineOnly, me],
  );
  const byDay = useMemo(() => {
    const map = {};
    for (const it of items) (map[it.date] ??= []).push(it);
    return map;
  }, [items]);

  const move = (n) => {
    const d = new Date(Date.UTC(month.y, month.m + n, 1));
    setMonth({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
    // al cambiar de mes, el día elegido pasa a ser de ese mes
    const first = d.toISOString().slice(0, 10);
    setSelected(first.slice(0, 7) === today.slice(0, 7) ? today : first);
  };
  const goToday = () => {
    setMonth({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 });
    setSelected(today);
  };

  const toggleDone = (it) =>
    act(
      () => api.setTaskDone(householdId, it.ev.id, it.date, !it.done, me),
      (d) => ({
        ...d,
        done: it.done
          ? d.done.filter((x) => !(x.event_id === it.ev.id && x.occurs_on === it.date))
          : [...d.done, { event_id: it.ev.id, occurs_on: it.date, done_by: me }],
      }),
    );

  // Ausencias: se pintan en el color de cada persona. "Solo lo mío" deja solo las tuyas.
  const absences = useMemo(
    () => (mineOnly ? data.absences.filter((a) => a.member_id === me) : data.absences),
    [data.absences, mineOnly, me],
  );
  // Las que coinciden en fechas se juntan en una sola fila
  const grouped = (list) => {
    const map = new Map();
    for (const a of list) {
      const key = `${a.starts_on}|${a.ends_on}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(a);
    }
    return [...map.values()];
  };
  const awayRows = (list) => (
    <ul className="list">
      {grouped(list).map((group) => {
        const own = group.find((a) => a.member_id === me);
        const ids = [...new Set(group.map((a) => a.member_id))];
        const names = ids.map((id) => (id === me ? 'Tú' : (byId[id]?.name ?? '?')));
        const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0];
        const verb = ids.length > 1 ? (own ? 'no estáis' : 'no están') : own ? 'no estás' : 'no está';
        const notes = [...new Set(group.map((a) => a.note).filter(Boolean))];
        return (
          <li
            key={group[0].id}
            className="away-row"
            onClick={() => own && setEditing({ absence: own })}
            style={{ '--who': ids.length === 1 ? byId[ids[0]]?.color : undefined }}
          >
            <AvatarStack ids={ids} byId={byId} size={28} />
            <div className="item-text">
              <span className="item-name">
                {who} {verb}
              </span>
              <span className="item-meta">{[rangeLabel(group[0]), ...notes].join(' · ')}</span>
            </div>
            {own && <span className="pill">Editar</span>}
          </li>
        );
      })}
    </ul>
  );
  const awaySelected = absentOn(absences, selected);
  const awaySoon = absentBetween(absences, today, addDays(today, 30));
  const awayPeople = [...new Set(absentBetween(absences, grid[0], grid[grid.length - 1]).map((a) => a.member_id))];

  const monthName = new Date(Date.UTC(month.y, month.m, 15)).toLocaleDateString('es-ES', {
    month: 'long',
    year: 'numeric',
  });
  const monthPrefix = `${month.y}-${String(month.m + 1).padStart(2, '0')}`;

  const rows = (list) => (
    <ul className="list">
      {list.map((it) => (
        <Row key={`${it.ev.id}-${it.date}`} it={it} byId={byId} me={me} onToggle={toggleDone} onOpen={() => setEditing({ ev: it.ev })} />
      ))}
    </ul>
  );

  return (
    <section>
      <div className="cal-bar">
        <div className="segmented">
          <button aria-selected={view === 'mes'} onClick={() => setView('mes')}>
            Mes
          </button>
          <button aria-selected={view === 'agenda'} onClick={() => setView('agenda')}>
            Próximos
          </button>
        </div>
        <label className="check-label mine">
          <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />
          Solo lo mío
        </label>
      </div>

      {view === 'mes' && (
        <>
          <div className="month-head">
            <button className="icon-btn" onClick={() => move(-1)} aria-label="Mes anterior">
              ‹
            </button>
            <button className="month-name" onClick={goToday}>
              {monthName}
            </button>
            <button className="icon-btn" onClick={() => move(1)} aria-label="Mes siguiente">
              ›
            </button>
          </div>
          <div className="month" role="grid">
            {WEEKDAYS.map((d) => (
              <span key={d} className="weekday">
                {d}
              </span>
            ))}
            {grid.map((iso) => {
              const list = byDay[iso] ?? [];
              const cls = [
                'day',
                iso.startsWith(monthPrefix) ? '' : 'out',
                iso === today ? 'today' : '',
                iso === selected ? 'sel' : '',
              ].join(' ');
              return (
                <button
                  key={iso}
                  className={cls}
                  onClick={() => setSelected(iso)}
                  aria-label={`${dayTitle(iso)}, ${list.length} cosas, ${absentOn(absences, iso).length} fuera`}
                  aria-pressed={iso === selected}
                >
                  <span>{Number(iso.slice(8))}</span>
                  <span className="dots">
                    {list.slice(0, 3).map((it) => (
                      <i key={it.ev.id} className={`${it.ev.kind} ${it.done ? 'done' : ''}`} />
                    ))}
                  </span>
                  <span className="away-bars">
                    {[...new Set(absentOn(absences, iso).map((a) => a.member_id))].slice(0, 5).map((id) => (
                      <i key={id} style={{ background: byId[id]?.color }} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          {awayPeople.length > 0 && (
            <div className="legend" aria-label="Quién falta este mes">
              <span>Fuera:</span>
              {awayPeople.map((id) => (
                <span key={id}>
                  <i style={{ background: byId[id]?.color }} />
                  {byId[id]?.name}
                </span>
              ))}
            </div>
          )}
          <div className="section-head">
            <h2>{dayTitle(selected)}</h2>
          </div>
          {awaySelected.length > 0 && awayRows(awaySelected)}
          {byDay[selected]?.length
            ? rows(byDay[selected])
            : awaySelected.length === 0 && <p className="empty">Nada este día.</p>}
        </>
      )}

      {view === 'agenda' &&
        (items.length === 0 ? (
          awaySoon.length === 0 && <p className="empty">Nada en los próximos 30 días.</p>
        ) : (
          Object.keys(byDay)
            .sort()
            .map((iso) => (
              <div key={iso} className="stack-tight">
                <div className="section-head">
                  <h2>{dayTitle(iso)}</h2>
                </div>
                {rows(byDay[iso])}
              </div>
            ))
        ))}

      {view === 'agenda' && awaySoon.length > 0 && (
        <div className="stack-tight">
          <div className="section-head">
            <h2>Fuera del piso</h2>
          </div>
          {awayRows(awaySoon)}
        </div>
      )}

      <button className="fab" onClick={() => setEditing({ date: view === 'mes' ? selected : today })}>
        + Apuntar
      </button>

      {editing?.absence && (
        <AbsenceForm
          absence={editing.absence}
          onBack={editing.absence.id ? null : () => setEditing({ date: editing.absence.starts_on })}
          onClose={() => setEditing(null)}
          onSave={async (a) => {
            if (await act(() => api.saveAbsence({ ...a, household_id: householdId, member_id: me }))) setEditing(null);
          }}
          onDelete={async (a) => {
            if (await act(() => api.deleteAbsence(a.id))) setEditing(null);
          }}
        />
      )}

      {editing && !editing.absence && (
        <EventForm
          onAway={(date) => setEditing({ absence: { starts_on: date, ends_on: date, note: '' } })}
          event={editing.ev}
          date={editing.date}
          members={data.members}
          onClose={() => setEditing(null)}
          onSave={async (e) => {
            if (await act(() => api.saveEvent({ ...e, household_id: householdId }))) setEditing(null);
          }}
          onDelete={async (e) => {
            const all = e.freq !== 'none' ? ' Se borran todas sus repeticiones.' : '';
            if (!confirm(`¿Borrar "${e.title}"?${all}`)) return;
            if (await act(() => api.deleteEvent(e.id))) setEditing(null);
          }}
        />
      )}
    </section>
  );
}

function Row({ it, byId, me, onToggle, onOpen }) {
  const { ev, who, done } = it;
  const names = who.length ? who.map((id) => (id === me ? 'Tú' : (byId[id]?.name ?? '?'))).join(', ') : null;
  const meta = [ev.start_time ? ev.start_time.slice(0, 5) : null, names, ev.freq !== 'none' ? repeatOf(ev).label : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className={done ? 'item is-done' : 'item'}>
      {ev.kind === 'task' ? (
        <button
          className="check"
          role="checkbox"
          aria-checked={done}
          aria-label={done ? `Desmarcar ${ev.title}` : `Marcar ${ev.title} como hecha`}
          onClick={() => onToggle(it)}
        >
          {done && '✓'}
        </button>
      ) : (
        <span className="event-mark" aria-hidden="true" />
      )}
      <div className="item-text" onClick={onOpen}>
        <span className="item-name">{ev.title}</span>
        <span className="item-meta">{meta}</span>
      </div>
      {who.length ? <AvatarStack ids={who} byId={byId} size={26} /> : <span className="pill">Todos</span>}
    </li>
  );
}

function EventForm({ event, date, members, onClose, onSave, onDelete, onAway }) {
  const startIds = [...(event?.assignees ?? [])].sort((a, b) => a.position - b.position).map((a) => a.member_id);
  const people = members.filter((m) => m.active || startIds.includes(m.id));
  const [kind, setKind] = useState(event?.kind ?? 'event');
  const [title, setTitle] = useState(event?.title ?? '');
  const [startsOn, setStartsOn] = useState(event?.starts_on ?? date);
  const [time, setTime] = useState(event?.start_time?.slice(0, 5) ?? '');
  const [repeat, setRepeat] = useState(event ? repeatOf(event).id : 'none');
  const [until, setUntil] = useState(event?.until ?? '');
  const [selected, setSelected] = useState(startIds); // en orden: es el orden de los turnos
  const [rotate, setRotate] = useState(event?.rotate ?? false);
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [busy, setBusy] = useState(false);

  const options = repeat === 'custom' ? [...REPEATS, repeatOf(event)] : REPEATS;
  const rep = options.find((r) => r.id === repeat);
  const canRotate = kind === 'task' && rep.freq !== 'none' && selected.length > 1;
  const badUntil = until && until < startsOn;

  const toggle = (id) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const submit = async (e) => {
    e.preventDefault();
    if (busy || badUntil) return;
    setBusy(true);
    await onSave({
      id: event?.id,
      kind,
      title: title.trim(),
      notes: notes.trim(),
      starts_on: startsOn,
      start_time: time || null,
      freq: rep.freq,
      every: rep.every,
      until: rep.freq === 'none' ? null : until || null,
      rotate: canRotate && rotate,
      assignees: selected,
    });
    setBusy(false);
  };

  return (
    <Sheet title={event ? 'Editar' : 'Apuntar en el calendario'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="segmented">
          <button type="button" aria-selected={kind === 'event'} onClick={() => setKind('event')}>
            Evento
          </button>
          <button type="button" aria-selected={kind === 'task'} onClick={() => setKind('task')}>
            Tarea
          </button>
          {!event && (
            <button type="button" aria-selected={false} onClick={() => onAway(startsOn)}>
              No estoy
            </button>
          )}
        </div>
        <label>
          {kind === 'task' ? 'Qué hay que hacer' : 'Qué pasa'}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === 'task' ? 'Sacar la basura, limpiar el baño…' : 'Viene el casero, cena…'}
            maxLength={80}
            required
            autoFocus={!event}
          />
        </label>
        <div className="row">
          <label className="grow">
            {rep.freq === 'none' ? 'Día' : 'Empieza'}
            <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
          </label>
          <label className="grow">
            Hora (opcional)
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        <div className="row">
          <label className="grow">
            Se repite
            <select value={repeat} onChange={(e) => setRepeat(e.target.value)}>
              {options.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          {rep.freq !== 'none' && (
            <label className="grow">
              Hasta (opcional)
              <input type="date" value={until} min={startsOn} onChange={(e) => setUntil(e.target.value)} />
            </label>
          )}
        </div>
        {badUntil && <p className="error">La fecha de fin es anterior al inicio.</p>}

        <div className="section-head">
          <h2>Para quién</h2>
          <span className="item-meta">{selected.length ? '' : 'Sin marcar a nadie = todos'}</span>
        </div>
        <ul className="list tight">
          {people.map((m) => (
            <li key={m.id} className="share-row">
              <label className="check-label">
                <input type="checkbox" checked={selected.includes(m.id)} onChange={() => toggle(m.id)} />
                {m.name}
              </label>
              {canRotate && rotate && selected.includes(m.id) && (
                <span className="item-meta">turno {selected.indexOf(m.id) + 1}</span>
              )}
            </li>
          ))}
        </ul>
        {canRotate && (
          <label className="check-label">
            <input type="checkbox" checked={rotate} onChange={(e) => setRotate(e.target.checked)} />
            Por turnos: cada vez le toca a uno
          </label>
        )}

        <label>
          Notas (opcional)
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
        </label>

        <button className="btn primary big" disabled={busy || badUntil}>
          Guardar
        </button>
        {event && (
          <button type="button" className="btn danger" onClick={() => onDelete(event)}>
            Borrar
          </button>
        )}
      </form>
    </Sheet>
  );
}

function AbsenceForm({ absence, onBack, onClose, onSave, onDelete }) {
  const [from, setFrom] = useState(absence.starts_on);
  const [to, setTo] = useState(absence.ends_on);
  const [note, setNote] = useState(absence.note ?? '');
  const [busy, setBusy] = useState(false);
  const bad = to < from;

  const submit = async (e) => {
    e.preventDefault();
    if (busy || bad) return;
    setBusy(true);
    await onSave({ id: absence.id, starts_on: from, ends_on: to, note: note.trim() });
    setBusy(false);
  };

  return (
    <Sheet title={absence.id ? 'Editar ausencia' : 'Apuntar en el calendario'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {onBack && (
          <div className="segmented">
            <button type="button" aria-selected={false} onClick={onBack}>
              Evento
            </button>
            <button type="button" aria-selected={false} onClick={onBack}>
              Tarea
            </button>
            <button type="button" aria-selected>
              No estoy
            </button>
          </div>
        )}
        <p className="muted small">Los días que no vas a estar en el piso. Tus compañeros los verán en tu color.</p>
        <div className="row">
          <label className="grow">
            Desde
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                if (to < e.target.value) setTo(e.target.value);
              }}
              required
            />
          </label>
          <label className="grow">
            Hasta (incluido)
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
          </label>
        </div>
        {bad && <p className="error">El último día es anterior al primero.</p>}
        <label>
          Nota (opcional)
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Navidad, viaje, casa de mis padres…" maxLength={80} />
        </label>
        <button className="btn primary big" disabled={busy || bad}>
          Guardar
        </button>
        {absence.id && (
          <button type="button" className="btn danger" onClick={() => onDelete(absence)}>
            Borrar
          </button>
        )}
      </form>
    </Sheet>
  );
}
