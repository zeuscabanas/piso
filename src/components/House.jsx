import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHouse } from '../lib/useHouse.js';
import { Home } from './Home.jsx';
import { Avatar, COLORS } from './Avatar.jsx';
import { Shopping } from './Shopping.jsx';
import { Expenses } from './Expenses.jsx';
import { Calendar } from './Calendar.jsx';
import { Activity, describe } from './Activity.jsx';
import { Settings } from './Settings.jsx';
import { Ajustes } from './Ajustes.jsx';
import { WhatsNew } from './Updates.jsx';

const TABS = [
  { id: 'inicio', label: 'Inicio', icon: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z' },
  { id: 'compra', label: 'Compra', icon: 'M6 6h15l-1.5 9h-12zM6 6 5 3H2m7 18a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z' },
  { id: 'gastos', label: 'Gastos', icon: 'M3 7h18v12H3zM3 11h18M7 15h4' },
  { id: 'calendario', label: 'Calendario', icon: 'M4 6h16v14H4zM4 10h16M8 3v4m8-4v4' },
  { id: 'piso', label: 'Piso', icon: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z' },
];

export function House({ householdId, me, memberships, google, onSwitch, onAdd, onLeft }) {
  const [tab, setTab] = useState(() => sessionStorage.getItem('piso-tab') ?? 'inicio');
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

  // cada persona lleva su color, por orden de llegada al piso
  const byId = useMemo(
    () => Object.fromEntries((data?.members ?? []).map((m, i) => [m.id, { ...m, color: COLORS[i % COLORS.length] }])),
    [data],
  );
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

  // Deslizar el dedo a los lados cambia de pestaña
  const touch = useRef(null);
  const [slide, setSlide] = useState('');
  const onTouchStart = (e) => {
    const t = e.touches[0];
    const blocked = e.target.closest('.sheet-backdrop, input, select, textarea');
    touch.current = blocked || e.touches.length > 1 ? null : { x: t.clientX, y: t.clientY, at: Date.now() };
  };
  const onTouchEnd = (e) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8 || Date.now() - start.at > 700) return;
    const i = TABS.findIndex((x) => x.id === tab);
    const next = TABS[i + (dx < 0 ? 1 : -1)];
    if (i < 0 || !next) return;
    setSlide(dx < 0 ? 'from-right' : 'from-left');
    setTab(next.id);
  };

  // Cada pestaña empieza arriba: no se hereda el scroll de la anterior
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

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
        <h1>{tab === 'inicio' ? data.household.name : (TABS.find((t) => t.id === tab)?.label ?? (tab === 'ajustes' ? 'Ajustes' : 'Novedades'))}</h1>
        <button
          className={`bell ${tab === 'actividad' ? 'on' : ''}`}
          onClick={() => setTab(tab === 'actividad' ? 'inicio' : 'actividad')}
          aria-label={unread ? `Novedades: ${unread} sin ver` : 'Novedades'}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7zm4 10a2 2 0 0 0 4 0" />
          </svg>
          {unread > 0 && <b className="badge">{unread > 9 ? '9+' : unread}</b>}
        </button>
        <button className="me" onClick={() => setTab(tab === 'ajustes' ? 'inicio' : 'ajustes')} aria-label="Tus ajustes">
          <Avatar member={byId[me]} size={34} you />
        </button>
      </header>
      {offline && <div className="offline">Sin conexión · viendo la última copia</div>}

      <main key={tab} className={slide} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {tab === 'inicio' && <Home {...ctx} go={setTab} />}
        {tab === 'compra' && <Shopping {...ctx} />}
        {tab === 'gastos' && <Expenses {...ctx} />}
        {tab === 'calendario' && <Calendar {...ctx} />}
        {tab === 'actividad' && <Activity {...ctx} seen={seen} />}
        {tab === 'ajustes' && <Ajustes {...ctx} google={google} />}
        {tab === 'piso' && (
          <Settings {...ctx} memberships={memberships} onSwitch={onSwitch} onAdd={onAdd} onLeft={onLeft} />
        )}
      </main>

      {toast && <div className={`toast ${toast.error ? 'is-error' : ''}`}>{toast.text}</div>}

      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => {
              setSlide('');
              setTab(t.id);
            }}
          >
            <span className="tab-icon">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={t.icon} />
              </svg>
            </span>
            {t.label}
          </button>
        ))}
      </nav>

      <WhatsNew />
    </div>
  );
}
