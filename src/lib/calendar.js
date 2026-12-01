// Fechas como texto "AAAA-MM-DD" y cálculo en UTC, para que los cambios de
// hora y las zonas horarias no muevan nada de día.

const DAY = 864e5;
const toMs = (iso) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso, n) => toIso(toMs(iso) + n * DAY);
export const diffDays = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);

export function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Suma meses manteniendo el día; si el mes no lo tiene (31 → febrero), el último.
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

// Días en que cae un evento entre from y to (incluidos).
// Devuelve [{ date, index }], con index = número de repetición (0 = la primera).
export function occurrences(ev, from, to) {
  const end = ev.until && ev.until < to ? ev.until : to;
  const start = ev.starts_on;
  if (end < start || end < from) return [];
  const every = Math.max(1, ev.every ?? 1);
  const out = [];

  if (ev.freq === 'none' || !ev.freq) {
    return start >= from && start <= end ? [{ date: start, index: 0 }] : [];
  }

  if (ev.freq === 'daily' || ev.freq === 'weekly') {
    const step = (ev.freq === 'weekly' ? 7 : 1) * every;
    let i = Math.max(0, Math.ceil(diffDays(start, from) / step));
    for (let date = addDays(start, i * step); date <= end; date = addDays(start, ++i * step)) {
      out.push({ date, index: i });
    }
    return out;
  }

  // mensual
  const [sy, sm] = start.split('-').map(Number);
  const [fy, fm] = from.split('-').map(Number);
  let i = Math.max(0, Math.floor(((fy - sy) * 12 + (fm - sm)) / every) - 1);
  for (let date = addMonths(start, i * every); date <= end; date = addMonths(start, ++i * every)) {
    if (date >= from) out.push({ date, index: i });
  }
  return out;
}

const assigneeIds = (ev) =>
  [...(ev.assignees ?? [])].sort((a, b) => a.position - b.position).map((a) => a.member_id);

// A quién le toca esa repetición. [] = a todo el piso.
export function assigneesFor(ev, index) {
  const ids = assigneeIds(ev);
  if (ev.rotate && ids.length > 1) return [ids[index % ids.length]];
  return ids;
}

// Todo lo que pasa entre dos fechas, ordenado por día y hora.
export function agenda(events, done, from, to, onlyFor) {
  const doneSet = new Set(done.map((d) => `${d.event_id}|${d.occurs_on}`));
  const out = [];
  for (const ev of events) {
    for (const { date, index } of occurrences(ev, from, to)) {
      const who = assigneesFor(ev, index);
      if (onlyFor && who.length && !who.includes(onlyFor)) continue;
      out.push({ ev, date, who, done: doneSet.has(`${ev.id}|${date}`) });
    }
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.ev.start_time ?? '').localeCompare(b.ev.start_time ?? '') ||
      a.ev.title.localeCompare(b.ev.title),
  );
}

// Semanas (de lunes a domingo) que cubren un mes. month: 0-11.
export function monthGrid(year, month) {
  const first = toIso(Date.UTC(year, month, 1));
  const weekday = (new Date(toMs(first)).getUTCDay() + 6) % 7; // lunes = 0
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = Math.ceil((weekday + daysInMonth) / 7) * 7;
  const start = addDays(first, -weekday);
  return Array.from({ length: cells }, (_, i) => addDays(start, i));
}

export const REPEATS = [
  { id: 'none', label: 'No se repite', freq: 'none', every: 1 },
  { id: 'daily', label: 'Cada día', freq: 'daily', every: 1 },
  { id: 'weekly', label: 'Cada semana', freq: 'weekly', every: 1 },
  { id: 'biweekly', label: 'Cada 2 semanas', freq: 'weekly', every: 2 },
  { id: 'monthly', label: 'Cada mes', freq: 'monthly', every: 1 },
];
export const repeatOf = (ev) =>
  REPEATS.find((r) => r.freq === ev.freq && r.every === (ev.every ?? 1)) ??
  { id: 'custom', label: `Cada ${ev.every} ${ev.freq === 'daily' ? 'días' : ev.freq === 'weekly' ? 'semanas' : 'meses'}`, freq: ev.freq, every: ev.every };

// Ausencias que tocan un día, o un rango de días
export const absentOn = (absences, iso) => absences.filter((a) => a.starts_on <= iso && iso <= a.ends_on);
export const absentBetween = (absences, from, to) => absences.filter((a) => a.starts_on <= to && from <= a.ends_on);

const shortDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
export const rangeLabel = (a) =>
  a.starts_on === a.ends_on ? shortDate(a.starts_on) : `${shortDate(a.starts_on)} – ${shortDate(a.ends_on)}`;
