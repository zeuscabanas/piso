import { useState } from 'react';
import { CHANGELOG } from '../changelog.js';
import { APP_VERSION, markVersionSeen, seenVersion, useApkUpdate, useAppUpdate } from '../lib/updates.js';
import { Sheet } from './Sheet.jsx';

const isNative = Boolean(window.Capacitor?.isNativePlatform?.());

// Aviso fijo arriba cuando hay una versión nueva lista para instalar.
export function UpdateBanner() {
  const { needRefresh, apply } = useAppUpdate();
  const apk = useApkUpdate();
  if (apk) {
    return (
      <div className="update-banner">
        <span>Hay una versión nueva de la app Android.</span>
        <a className="btn small primary" href={apk.url} target="_blank" rel="noreferrer">
          Descargar
        </a>
      </div>
    );
  }
  if (!needRefresh) return null;
  return (
    <div className="update-banner">
      <span>Hay una versión nueva.</span>
      <button className="btn small primary" onClick={apply}>
        Actualizar
      </button>
    </div>
  );
}

function Notes({ entries }) {
  return entries.map((v) => (
    <div key={v.version} className="release">
      <h3>
        Versión {v.version} <span className="item-meta">{v.date}</span>
      </h3>
      <ul>
        {v.changes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </div>
  ));
}

// Tras actualizarse, enseña una vez las novedades de la versión nueva.
export function WhatsNew() {
  const [open, setOpen] = useState(() => {
    const seen = seenVersion();
    if (!seen) markVersionSeen(); // primera vez: nada que anunciar
    return Boolean(seen) && seen !== APP_VERSION;
  });
  if (!open) return null;
  const close = () => {
    markVersionSeen();
    setOpen(false);
  };
  const seen = seenVersion();
  const idx = CHANGELOG.findIndex((v) => v.version === seen);
  const fresh = idx > 0 ? CHANGELOG.slice(0, idx) : CHANGELOG.slice(0, 1);
  return (
    <Sheet title="Novedades" onClose={close}>
      <Notes entries={fresh} />
      <button className="btn primary big" onClick={close}>
        Entendido
      </button>
    </Sheet>
  );
}

// Bloque de "Versión" en la pestaña Piso.
export function VersionCard() {
  const { needRefresh, apply, check, checking } = useAppUpdate();
  const [open, setOpen] = useState(false);
  return (
    <div className="card">
      <div className="section-head">
        <h2>Versión</h2>
      </div>
      <div className="card-row">
        <div className="item-text">
          <span className="item-name">Versión {APP_VERSION}</span>
          <span className="item-meta">{needRefresh ? 'Hay una versión nueva' : 'Se actualiza sola al abrir la app'}</span>
        </div>
        {needRefresh ? (
          <button className="btn small primary" onClick={apply}>
            Actualizar
          </button>
        ) : (
          // En la web la app ya se actualiza sola; el botón solo queda en la app Android
          isNative && (
            <button className="btn small" onClick={check} disabled={checking}>
              {checking ? 'Buscando…' : 'Buscar'}
            </button>
          )
        )}
      </div>
      <button className="btn ghost small" onClick={() => setOpen(true)}>
        Ver novedades
      </button>
      {open && (
        <Sheet title="Novedades" onClose={() => setOpen(false)}>
          <Notes entries={CHANGELOG} />
        </Sheet>
      )}
    </div>
  );
}
