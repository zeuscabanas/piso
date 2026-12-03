// Backend falso en memoria para probar la interfaz (?demo). No guarda nada.
import { splitEqually } from './money.js';

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const today = (offset = 0) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);

export function createDemoApi() {
  const h = 'demo-house';
  const [cesar, ana, luis] = [uid(), uid(), uid()];
  const ids = [cesar, ana, luis];
  let actId = 0;
  const db = {
    household: { id: h, name: 'Piso de prueba', join_code: 'DEMO2345' },
    members: [
      { id: cesar, household_id: h, name: 'César', active: true },
      { id: ana, household_id: h, name: 'Ana', active: true },
      { id: luis, household_id: h, name: 'Luis', active: true },
    ],
    items: [],
    expenses: [],
    activity: [],
    events: [],
    done: [],
    absences: [],
  };
  const demoAvatars = {};
  const listeners = new Set();
  const changed = () => listeners.forEach((cb) => setTimeout(cb, 0));
  const log = (member_id, kind, data) =>
    db.activity.unshift({ id: ++actId, household_id: h, member_id, kind, data, created_at: now() });

  const seedItem = (name, by, note, done) => {
    db.items.push({
      id: uid(), household_id: h, name, note: note ?? null, done: !!done,
      added_by: by, done_by: done ? ana : null, created_at: now(), done_at: done ? now() : null,
    });
    log(by, 'item_added', { name });
  };
  const seedExpense = (title, amount, paid_by, who, daysAgo) => {
    db.expenses.push({
      id: uid(), household_id: h, title, amount_cents: amount, paid_by, kind: 'expense',
      spent_on: today(daysAgo), created_at: now(), shares: splitEqually(amount, who),
    });
    log(paid_by, 'expense_added', { title, amount_cents: amount, paid_by });
  };
  seedExpense('Fianza del wifi', 6000, cesar, ids, 6);
  seedExpense('Compra Mercadona', 8743, ana, ids, 3);
  seedExpense('Productos de limpieza', 1890, luis, ids, 2);
  seedExpense('Cena del viernes', 4200, cesar, [cesar, ana], 1);
  seedItem('Leche', ana, '2 bricks');
  seedItem('Papel de cocina', luis);
  seedItem('Huevos', cesar, 'docena');
  seedItem('Lavavajillas', ana, null, true);

  const seedEvent = (e, who) =>
    db.events.push({
      id: uid(), household_id: h, notes: null, start_time: null, freq: 'none', every: 1, until: null, rotate: false,
      ...e, assignees: who.map((member_id, position) => ({ member_id, position })),
    });
  seedEvent({ kind: 'task', title: 'Sacar la basura', starts_on: today(9), freq: 'daily', every: 2, rotate: true }, ids);
  seedEvent({ kind: 'task', title: 'Limpiar el baño', starts_on: today(5), freq: 'weekly', rotate: true }, ids);
  seedEvent({ kind: 'event', title: 'Viene el casero', starts_on: today(-2), start_time: '18:30' }, []);
  seedEvent({ kind: 'event', title: 'Pagar el alquiler', starts_on: today(20), freq: 'monthly' }, [cesar]);
  seedEvent({ kind: 'event', title: 'Cena de piso', starts_on: today(-5), start_time: '21:00' }, [cesar, ana]);
  db.done.push({ event_id: db.events[0].id, occurs_on: today(1), done_by: ana });

  db.absences.push(
    { id: uid(), household_id: h, member_id: ana, starts_on: today(-3), ends_on: today(-8), note: 'Puente' },
    { id: uid(), household_id: h, member_id: luis, starts_on: today(-6), ends_on: today(-6), note: null },
    { id: uid(), household_id: h, member_id: cesar, starts_on: today(-21), ends_on: today(-33), note: 'Navidad' },
    { id: uid(), household_id: h, member_id: ana, starts_on: today(-21), ends_on: today(-33), note: null },
  );

  const sortExpenses = () =>
    db.expenses.sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at));

  return {
    init: async () => 'demo-user',
    account: async () => ({ email: null, authError: null, enabled: true }),
    linkGoogle: async () => { throw new Error('En el modo demo no hay cuentas.'); },
    signInGoogle: async () => { throw new Error('En el modo demo no hay cuentas.'); },
    finishNativeSignIn: async () => false,
    signOut: async () => {},
    myHouseholds: async () => [{ household_id: h, member_id: cesar }],
    createHousehold: async () => ({ household_id: h, member_id: cesar, join_code: db.household.join_code }),
    preview: async () => ({ household_id: h, name: db.household.name, members: db.members }),
    join: async () => ({ household_id: h, member_id: cesar }),
    leave: async () => {},
    setMyAvatar: async (_h, data) => {
      const m = db.members.find((x) => x.id === cesar);
      m.avatar_at = data ? now() : null;
      demoAvatars[cesar] = data;
      changed();
    },
    loadAvatars: async (ids) => ids.filter((id) => demoAvatars[id]).map((id) => ({ member_id: id, data: demoAvatars[id] })),
    renameMe: async (_h, name) => { db.members.find((m) => m.id === cesar).name = name; changed(); },
    rotateCode: async () => { db.household.join_code = 'NUEV2345'; changed(); },
    renameHousehold: async (_h, name) => { db.household.name = name; changed(); },
    setMemberActive: async (id, active) => {
      db.members.find((m) => m.id === id).active = active;
      changed();
    },
    load: async () => {
      sortExpenses();
      return JSON.parse(JSON.stringify(db));
    },
    addItem: async (_h, name, note, me) => {
      const it = { id: uid(), household_id: h, name, note: note || null, done: false, added_by: me, created_at: now() };
      db.items.push(it);
      log(me, 'item_added', { name });
      changed();
      return it;
    },
    setItemDone: async (id, done, me) => {
      const it = db.items.find((i) => i.id === id);
      Object.assign(it, { done, done_by: done ? me : null, done_at: done ? now() : null });
      if (done) log(me, 'item_bought', { name: it.name });
      changed();
    },
    deleteItem: async (id) => { db.items = db.items.filter((i) => i.id !== id); changed(); },
    clearDone: async () => { db.items = db.items.filter((i) => !i.done); changed(); },
    saveExpense: async (e) => {
      const total = e.shares.reduce((a, s) => a + s.share_cents, 0);
      if (total !== e.amount_cents) throw new Error('El reparto no suma el total.');
      const isNew = !e.id;
      if (isNew) db.expenses.push({ ...e, id: uid(), created_at: now(), kind: e.kind ?? 'expense' });
      else Object.assign(db.expenses.find((x) => x.id === e.id), e);
      log(cesar, e.kind === 'settlement' ? 'settlement_added' : isNew ? 'expense_added' : 'expense_updated', {
        title: e.title, amount_cents: e.amount_cents, paid_by: e.paid_by,
        to: e.kind === 'settlement' ? e.shares[0].member_id : null,
      });
      changed();
    },
    deleteExpense: async (id) => {
      const e = db.expenses.find((x) => x.id === id);
      db.expenses = db.expenses.filter((x) => x.id !== id);
      log(cesar, 'expense_deleted', { title: e.title, amount_cents: e.amount_cents });
      changed();
    },
    saveEvent: async (e) => {
      const row = { ...e, assignees: e.assignees.map((member_id, position) => ({ member_id, position })) };
      if (e.id) Object.assign(db.events.find((x) => x.id === e.id), row);
      else db.events.push({ ...row, id: uid() });
      log(cesar, e.id ? 'event_updated' : 'event_added', { title: e.title, kind: e.kind });
      changed();
    },
    deleteEvent: async (id) => {
      const e = db.events.find((x) => x.id === id);
      db.events = db.events.filter((x) => x.id !== id);
      log(cesar, 'event_deleted', { title: e.title, kind: e.kind });
      changed();
    },
    setTaskDone: async (_h, eventId, date, done, me) => {
      db.done = db.done.filter((d) => !(d.event_id === eventId && d.occurs_on === date));
      if (done) {
        db.done.push({ event_id: eventId, occurs_on: date, done_by: me });
        log(me, 'task_done', { title: db.events.find((x) => x.id === eventId).title });
      }
      changed();
    },
    saveAbsence: async (a) => {
      if (a.id) Object.assign(db.absences.find((x) => x.id === a.id), a);
      else {
        db.absences.push({ ...a, id: uid(), member_id: cesar });
        log(cesar, 'absence_added', { starts_on: a.starts_on, ends_on: a.ends_on });
      }
      db.absences.sort((x, y) => x.starts_on.localeCompare(y.starts_on));
      changed();
    },
    deleteAbsence: async (id) => { db.absences = db.absences.filter((x) => x.id !== id); changed(); },
    subscribe: (_h, cb) => {
      listeners.add(cb);
      return { ping: () => {}, close: () => listeners.delete(cb) };
    },
  };
}
