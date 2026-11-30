import { useCallback, useEffect, useState } from 'react';
import { api, isConfigured, isDemo } from './lib/api.js';
import { Onboarding } from './components/Onboarding.jsx';
import { House } from './components/House.jsx';
import { UpdateBanner } from './components/Updates.jsx';

const MEMBERSHIPS = 'piso-memberships';
const CURRENT = 'piso-current';

const readJson = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function App() {
  const [memberships, setMemberships] = useState(() => readJson(MEMBERSHIPS, null));
  const [current, setCurrent] = useState(() => localStorage.getItem(CURRENT));
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);

  const reload = useCallback(async () => {
    try {
      await api.init();
      const list = await api.myHouseholds();
      setMemberships(list);
      localStorage.setItem(MEMBERSHIPS, JSON.stringify(list));
      setError(null);
      return list;
    } catch (e) {
      // Sin conexión: seguimos con lo último que sabíamos
      setMemberships((m) => {
        if (!m) setError(e.message);
        return m;
      });
      return null;
    }
  }, []);

  useEffect(() => {
    if (isConfigured) reload();
  }, [reload]);

  const select = (h) => {
    localStorage.setItem(CURRENT, h);
    setCurrent(h);
    setAdding(false);
  };

  if (!isConfigured) {
    return (
      <Center>
        <h1>Piso</h1>
        <p className="muted">
          Falta conectar la base de datos. Define <code>VITE_SUPABASE_URL</code> y{' '}
          <code>VITE_SUPABASE_ANON_KEY</code>, o abre la app con <code>?demo</code> para probarla.
        </p>
      </Center>
    );
  }

  let body;
  if (!memberships) {
    body = (
      <Center>
        {error ? (
          <>
            <p>No se ha podido conectar.</p>
            <p className="muted small">{error}</p>
            <button className="btn primary" onClick={reload}>
              Reintentar
            </button>
          </>
        ) : (
          <div className="spinner" aria-label="Cargando" />
        )}
      </Center>
    );
  } else {
    const mine = memberships.find((m) => m.household_id === current) ?? memberships[0];
    if (!mine || adding) {
      body = (
        <Onboarding
          canCancel={Boolean(mine)}
          onCancel={() => setAdding(false)}
          onDone={async (h) => {
            await reload();
            select(h);
          }}
        />
      );
    } else {
      body = (
        <House
          key={mine.household_id}
          householdId={mine.household_id}
          me={mine.member_id}
          memberships={memberships}
          onSwitch={select}
          onAdd={() => setAdding(true)}
          onLeft={async () => {
            localStorage.removeItem(`piso-cache-${mine.household_id}`);
            localStorage.removeItem(CURRENT);
            setCurrent(null);
            await reload();
          }}
        />
      );
    }
  }

  return (
    <>
      {isDemo && <div className="demo-flag">Modo demo · nada se guarda</div>}
      <UpdateBanner />
      {body}
    </>
  );
}

function Center({ children }) {
  return <div className="center">{children}</div>;
}
