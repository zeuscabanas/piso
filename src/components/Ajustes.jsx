import { useState } from 'react';
import { api } from '../lib/api.js';
import { getTheme, setTheme } from '../lib/theme.js';
import { VersionCard } from './Updates.jsx';
import { Avatar } from './Avatar.jsx';

const APK_URL = 'https://github.com/zeuscabanas/piso/releases/latest/download/piso.apk';
const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
const THEMES = [
  { id: 'auto', label: 'Automática' },
  { id: 'light', label: 'Clara' },
  { id: 'dark', label: 'Oscura' },
];

// Ajustes personales y de este dispositivo. Se abre tocando tu icono.
export function Ajustes({ me, byId, act, householdId, google }) {
  const [theme, setThemeState] = useState(getTheme);
  const mine = byId[me];

  const rename = () => {
    const name = prompt('Tu nombre en el piso', mine?.name)?.trim().slice(0, 30);
    if (name && name !== mine?.name) act(() => api.renameMe(householdId, name));
  };

  return (
    <section className="stack">
      <div className="card">
        <div className="section-head">
          <h2>Tu perfil</h2>
        </div>
        <div className="card-row">
          <Avatar member={mine} size={44} />
          <div className="item-text">
            <span className="item-name">{mine?.name}</span>
            <span className="item-meta">Así te ven tus compañeros</span>
          </div>
          <button className="btn small" onClick={rename}>
            Cambiar nombre
          </button>
        </div>
      </div>

      <div className="card">
        <div className="section-head">
          <h2>Apariencia</h2>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Apariencia">
          {THEMES.map((t) => (
            <button
              key={t.id}
              role="radio"
              aria-checked={theme === t.id}
              aria-selected={theme === t.id}
              onClick={() => {
                setTheme(t.id);
                setThemeState(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {(google.account.enabled || google.account.email) && (
        <div className="card">
          <div className="section-head">
            <h2>Tu cuenta</h2>
          </div>
          {google.account.email ? (
            <>
              <p className="small">
                Tus pisos están guardados en <strong>{google.account.email}</strong>. En otro móvil, entra con Google
                y aparecerán.
              </p>
              <button
                className="btn ghost small"
                onClick={() => {
                  if (confirm('Este dispositivo saldrá de tu cuenta. Tus pisos siguen en ella.')) google.signOut();
                }}
              >
                Cerrar sesión
              </button>
            </>
          ) : (
            <>
              <p className="muted small">
                Ahora tus pisos solo viven en este dispositivo. Guárdalos con Google para recuperarlos si cambias de
                móvil o quieres entrar desde otro.
              </p>
              <button className="btn" onClick={google.link}>
                Guardar con Google
              </button>
            </>
          )}
        </div>
      )}

      <VersionCard />

      {!isNative && (
        <div className="card">
          <div className="section-head">
            <h2>App para Android</h2>
          </div>
          <p className="muted small">
            Instala la app en tu móvil Android. En iPhone: Compartir → Añadir a pantalla de inicio.
          </p>
          <a className="btn" href={APK_URL}>
            Descargar APK
          </a>
        </div>
      )}
    </section>
  );
}
