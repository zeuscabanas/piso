import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHouse } from '../lib/useHouse.js';
import { Shopping } from './Shopping.jsx';
import { Expenses } from './Expenses.jsx';
import { Calendar } from './Calendar.jsx';
import { Activity, describe } from './Activity.jsx';
import { Settings } from './Settings.jsx';
import { WhatsNew } from './Updates.jsx';

const TABS = [
  { id: 'compra', label: 'Compra', icon: 'M6 6h15l-1.5 9h-12zM6 6 5 3H2m7 18a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z' },
  { id: 'gastos', label: 'Gastos', icon: 'M3 7h18v12H3zM3 11h18M7 15h4' },
  { id: 'calendario', label: 'Calendario', icon: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4' },
  { id: 'actividad', label: 'Actividad', icon: 'M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7zm4 10a2 2 0 0 0 4 0' },
  { id: 'piso', label: 'Piso', icon: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z' },
];

export function House({ householdId, me, memberships, onSwitch, onAdd, onLeft }) {
  const [tab, setTab] = useState(() => sessionStorage.getItem('piso-tab') ?? 'compra');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const seenKey = `piso-seen-activity-${householdId}`;
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(seenKey) ?? 0));

  const showToast = useCallback((t) => {
    const text = t.error
      ? t.error
      : describe(t.activity, Object.fromEntries(t.members.map((m) => [m.id, m])), null) +
        (t.more ? ` (y ${t.more} más)` : '');
    setToast({ text, error: Boolean(t.error) });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const { data, offline, act } = useHouse(householdId, me, { onToast: showToast, onLost: onLeft });

  const byId = useMemo(() => Object.fromEntries((data?.members ?? []).map((m) => [m.id, m])), [data]);
  const topActivity = data?.activity[0]?.id ?? 0;
  const unread = (data?.activity ?? []).filter((a) => a.id > seen && a.member_id !== me).length;

  useEffect(() => {
    sessionStorage.setItem('piso-tab', tab);
    if (tab === 'actividad' && topActivity > seen) {
      localStorage.setItem(seenKey, String(topActivity));
      // el contador se pone a cero al salir de la pestaña, para que se vea qué es nuevo
      return () => setSeen(topActivity);
    }
  }, [tab, topActivity, seen, seenKey]);

  if (!data) {
    return (
      <div className="center">
        {offline ? <p className="muted">Sin conexión y sin datos guardados todavía.</p> : <div className="spinner" />}
      </div>
    );
  }

  const ctx = { data, me, byId, act, householdId };

  return (
    <div className="app">
      <header className="topbar">
        <h1>{data.household.name}</h1>
        <span className="who">{byId[me]?.name}</span>
      </header>
      {offline && <div className="offline">Sin conexión · viendo la última copia</div>}

      <main>
        {tab === 'compra' && <Shopping {...ctx} />}
        {tab === 'gastos' && <Expenses {...ctx} />}
        {tab === 'calendario' && <Calendar {...ctx} />}
        {tab === 'actividad' && <Activity {...ctx} seen={seen} />}
        {tab === 'piso' && (
          <Settings {...ctx} memberships={memberships} onSwitch={onSwitch} onAdd={onAdd} onLeft={onLeft} />
        )}
      </main>

      {toast && <div className={`toast ${toast.error ? 'is-error' : ''}`}>{toast.text}</div>}

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <span className="tab-icon">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={t.icon} />
              </svg>
              {t.id === 'actividad' && unread > 0 && <b className="badge">{unread > 9 ? '9+' : unread}</b>}
            </span>
            {t.label}
          </button>
        ))}
      </nav>

      <WhatsNew />
    </div>
  );
}
