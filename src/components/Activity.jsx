import { formatMoney } from '../lib/money.js';
import { Avatar } from './Avatar.jsx';

// Frase en castellano para cada tipo de actividad.
export function describe(a, byId, me) {
  const who = a.member_id === me && me ? 'Tú' : (byId[a.member_id]?.name ?? 'Alguien');
  const you = who === 'Tú';
  const v = (yo, otro) => (you ? yo : otro);
  const d = a.data ?? {};
  const money = d.amount_cents != null ? formatMoney(d.amount_cents) : '';
  switch (a.kind) {
    case 'item_added':
      return `${who} ${v('has añadido', 'ha añadido')} ${d.name} a la lista`;
    case 'item_bought':
      return `${who} ${v('has comprado', 'ha comprado')} ${d.name}`;
    case 'expense_added':
      return `${who} ${v('has apuntado', 'ha apuntado')} ${d.title} (${money})`;
    case 'expense_updated':
      return `${who} ${v('has cambiado', 'ha cambiado')} ${d.title} (${money})`;
    case 'expense_deleted':
      return `${who} ${v('has borrado', 'ha borrado')} ${d.title} (${money})`;
    case 'settlement_added':
      return `${byId[d.paid_by]?.name ?? 'Alguien'} ha pagado ${money} a ${byId[d.to]?.name ?? 'alguien'}`;
    case 'event_added':
      return `${who} ${v('has apuntado', 'ha apuntado')} en el calendario: ${d.title}`;
    case 'event_updated':
      return `${who} ${v('has cambiado', 'ha cambiado')} en el calendario: ${d.title}`;
    case 'event_deleted':
      return `${who} ${v('has quitado', 'ha quitado')} del calendario: ${d.title}`;
    case 'task_done':
      return `${who} ${v('has hecho', 'ha hecho')}: ${d.title}`;
    case 'absence_added': {
      const f = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
      const days = d.starts_on === d.ends_on ? `el ${f(d.starts_on)}` : `del ${f(d.starts_on)} al ${f(d.ends_on)}`;
      return `${who} no ${v('estarás', 'estará')} en el piso ${days}`;
    }
    case 'device_joined':
      return `${d.name} ha entrado desde un dispositivo nuevo`;
    case 'code_rotated':
      return `${who} ${v('has cambiado', 'ha cambiado')} el código del piso`;
    case 'member_joined':
      return `${d.name} ha entrado en el piso`;
    case 'member_left':
      return `${d.name} ya no vive en el piso`;
    case 'member_back':
      return `${d.name} vuelve al piso`;
    case 'household_created':
      return `${who} ${v('has creado', 'ha creado')} el piso`;
    default:
      return `${who}: ${a.kind}`;
  }
}

function when(iso) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'ahora';
  if (mins < 60) return `hace ${mins} min`;
  if (mins < 60 * 24) return `hace ${Math.round(mins / 60)} h`;
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export function Activity({ data, me, byId, seen }) {
  if (!data.activity.length) return <p className="empty">Todavía no ha pasado nada.</p>;
  return (
    <section>
      <ul className="list">
        {data.activity.map((a) => (
          <li key={a.id} className={a.id > seen && a.member_id !== me ? 'activity is-new' : 'activity'}>
            <Avatar member={byId[a.member_id]} size={30} />
            <div className="item-text">
              <span className="item-name">{describe(a, byId, me)}</span>
              <span className="item-meta">{when(a.created_at)}</span>
            </div>
            <span className="dot" aria-hidden="true" />
          </li>
        ))}
      </ul>
    </section>
  );
}
