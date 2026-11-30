import { useCallback, useEffect, useState } from 'react';
import { api, authErrorText, isConfigured, isDemo } from './lib/api.js';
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
  const [account, setAccount] = useState({ email: null });
  const [notice, setNotice] = useState(null);

  const reload = useCallback(async () => {
    try {
      await api.init();
      const list = await api.myHouseholds();
      const acc = await api.account();
      setAccount(acc);
      if (acc.authError) setNotice({ code: acc.authError, text: authErrorText(acc.authError) });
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

  // App Android: Google devuelve al usuario a la app con un enlace
  useEffect(() => {
    if (!isConfigured || !window.Capacitor?.isNativePlatform?.()) return;
    let handle;
    import('@capacitor/app').then(({ App: Native }) => {
      handle = Native.addListener('appUrlOpen', async ({ url }) => {
        try {
          if (await api.finishNativeSignIn(url)) await reload();
        } catch (e) {
          setNotice({ text: e.message });
        }
      });
    });
    return () => handle?.then?.((h) => h.remove());
  }, [reload]);

  const google = {
    account,
    link: () => api.linkGoogle().catch((e) => setNotice({ text: e.message })),
    signIn: () => api.signInGoogle().catch((e) => setNotice({ text: e.message })),
    signOut: async () => {
      await api.signOut();
      localStorage.removeItem(MEMBERSHIPS);
      localStorage.removeItem(CURRENT);
      setMemberships(null);
      setCurrent(null);
      await reload();
    },
  };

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
          google={google}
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
          google={google}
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
      {notice && (
        <div className="notice" role="alert">
          <span>{notice.text}</span>
          {notice.code === 'identity_already_exists' && (
            <button
              className="btn small primary"
              onClick={() => {
                setNotice(null);
                google.signIn();
              }}
            >
              Entrar con esa cuenta
            </button>
          )}
          <button className="icon-btn" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}
      {body}
    </>
  );
}

function Center({ children }) {
  return <div className="center">{children}</div>;
}
