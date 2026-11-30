import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Crear un piso o unirse a uno con su código. El enlace de invitación
// (?c=CODIGO) deja el código ya puesto.
export function Onboarding({ onDone, canCancel, onCancel, google }) {
  const invited = new URLSearchParams(location.search).get('c') ?? '';
  const [mode, setMode] = useState(invited ? 'join' : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [houseName, setHouseName] = useState('');
  const [myName, setMyName] = useState('');
  const [code, setCode] = useState(invited);
  const [preview, setPreview] = useState(null);

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const finish = (h) => {
    if (invited) history.replaceState(null, '', location.pathname);
    onDone(h);
  };

  const lookUp = () => run(async () => setPreview(await api.preview(code)));

  useEffect(() => {
    if (invited) lookUp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = (e) => {
    e.preventDefault();
    run(async () => finish((await api.createHousehold(houseName, myName)).household_id));
  };
  const joinAs = (memberId, name) =>
    run(async () => finish((await api.join(code, memberId, name)).household_id));

  return (
    <div className="onboarding">
      <div className="brand">
        <img src="./icon.svg" alt="" width="72" height="72" />
        <h1>Piso</h1>
        <p className="muted">La compra y los gastos del piso, entre todos.</p>
      </div>

      {!mode && (
        <div className="stack">
          <button className="btn primary big" onClick={() => setMode('join')}>
            Tengo un código
          </button>
          <button className="btn big" onClick={() => setMode('create')}>
            Crear un piso nuevo
          </button>
          {canCancel ? (
            <button className="btn ghost" onClick={onCancel}>
              Cancelar
            </button>
          ) : (
            google.account.enabled && !google.account.email && (
              <button className="btn ghost" onClick={google.signIn}>
                Ya tengo cuenta: entrar con Google
              </button>
            )
          )}
          {!canCancel && google.account.email && (
            <p className="muted small" style={{ textAlign: 'center' }}>
              Has entrado como {google.account.email}.{' '}
              <button className="link" onClick={google.signOut}>
                Salir
              </button>
            </p>
          )}
        </div>
      )}

      {mode === 'create' && (
        <form className="stack" onSubmit={create}>
          <label>
            Nombre del piso
            <input
              value={houseName}
              onChange={(e) => setHouseName(e.target.value)}
              placeholder="Piso de Marqués de Viana"
              maxLength={60}
              required
              autoFocus
            />
          </label>
          <label>
            Tu nombre
            <input value={myName} onChange={(e) => setMyName(e.target.value)} maxLength={30} required />
          </label>
          <button className="btn primary big" disabled={busy}>
            Crear piso
          </button>
          <button type="button" className="btn ghost" onClick={() => setMode(null)}>
            Atrás
          </button>
        </form>
      )}

      {mode === 'join' && !preview && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            lookUp();
          }}
        >
          <label>
            Código del piso
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABCD2345"
              maxLength={12}
              autoCapitalize="characters"
              autoComplete="off"
              required
              autoFocus
            />
          </label>
          <button className="btn primary big" disabled={busy}>
            Continuar
          </button>
          <button type="button" className="btn ghost" onClick={() => setMode(null)}>
            Atrás
          </button>
        </form>
      )}

      {mode === 'join' && preview && (
        <div className="stack">
          <p>
            Vas a entrar en <strong>{preview.name}</strong>. ¿Quién eres?
          </p>
          {preview.members.map((m) => (
            <button
              key={m.id}
              className="btn big"
              disabled={busy || m.protected}
              title={m.protected ? 'Cuenta guardada con Google' : undefined}
              onClick={() => joinAs(m.id, null)}
            >
              Soy {m.name}
              {m.protected && ' · entra con Google'}
            </button>
          ))}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              joinAs(null, myName);
            }}
          >
            <input
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              placeholder="Soy nuevo: mi nombre"
              maxLength={30}
              required
            />
            <button className="btn primary" disabled={busy}>
              Entrar
            </button>
          </form>
          <button className="btn ghost" onClick={() => setPreview(null)}>
            Atrás
          </button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  );
}
