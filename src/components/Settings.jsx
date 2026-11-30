import { useState } from 'react';
import { api } from '../lib/api.js';
import { VersionCard } from './Updates.jsx';
import { Avatar } from './Avatar.jsx';

const APK_URL = 'https://github.com/zeuscabanas/piso/releases/latest/download/piso.apk';
const isNative = Boolean(window.Capacitor?.isNativePlatform?.());

export function Settings({ data, me, byId, act, householdId, memberships, onSwitch, onAdd, onLeft }) {
  const [copied, setCopied] = useState(false);
  const code = data.household.join_code;
  const link = `${location.origin}${location.pathname}?c=${code}`;

  const invite = async () => {
    const text = `Únete a "${data.household.name}" en Piso: ${link}`;
    try {
      if (navigator.share) return await navigator.share({ title: 'Piso', text });
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const rename = () => {
    const name = prompt('Nombre del piso', data.household.name)?.trim();
    if (name && name !== data.household.name) act(() => api.renameHousehold(householdId, name));
  };

  const leave = async () => {
    if (!confirm('Este dispositivo saldrá del piso. Tus gastos se quedan y puedes volver con el código.')) return;
    try {
      await api.leave(householdId);
      onLeft();
    } catch (e) {
      alert(e.message);
    }
  };

  const others = memberships.filter((m) => m.household_id !== householdId);

  return (
    <section className="stack">
      <div className="card">
        <span className="label">Código del piso</span>
        <div className="code">{code}</div>
        <p className="muted small">Quien tenga este código puede entrar y ver la lista y los gastos.</p>
        <button className="btn primary" onClick={invite}>
          {copied ? 'Copiado' : 'Invitar a alguien'}
        </button>
      </div>

      <div className="card">
        <div className="section-head">
          <h2>Quién vive aquí</h2>
        </div>
        <ul className="list tight">
          {data.members.map((m) => (
            <li key={m.id} className="balance">
              <Avatar member={byId[m.id]} size={32} />
              <span className={m.active ? 'item-name grow' : 'item-name grow muted'}>
                {m.name}
                {m.id === me && <span className="you"> (tú)</span>}
                {!m.active && ' · ya no vive aquí'}
              </span>
              {m.id !== me && (
                <button
                  className="btn ghost small"
                  onClick={() => {
                    if (m.active && !confirm(`¿Marcar que ${m.name} ya no vive en el piso? Sus gastos se conservan.`)) return;
                    act(() => api.setMemberActive(m.id, !m.active));
                  }}
                >
                  {m.active ? 'Se ha ido' : 'Ha vuelto'}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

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

      <div className="card stack">
        <button className="btn" onClick={rename}>
          Cambiar el nombre del piso
        </button>
        {others.map((m) => (
          <button key={m.household_id} className="btn" onClick={() => onSwitch(m.household_id)}>
            Cambiar a mi otro piso
          </button>
        ))}
        <button className="btn" onClick={onAdd}>
          Entrar en otro piso
        </button>
        <button className="btn danger" onClick={leave}>
          Salir de este piso
        </button>
      </div>
    </section>
  );
}
