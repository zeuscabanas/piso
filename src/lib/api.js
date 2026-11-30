// Capa de datos. Dos implementaciones con la misma interfaz:
//  - Supabase (la real)
//  - demo en memoria (añade ?demo a la URL) para probar la interfaz sin backend
import { createClient } from '@supabase/supabase-js';
import { createDemoApi } from './demo.js';

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isDemo = new URLSearchParams(location.search).has('demo');
export const isConfigured = isDemo || Boolean(URL_ && KEY);

const ERRORS = {
  bad_code: 'Ese código no existe. Revísalo.',
  bad_member: 'Esa persona no está en el piso.',
  name_required: 'Escribe tu nombre.',
  household_full: 'El piso está lleno.',
  too_many_households: 'Este dispositivo ya está en demasiados pisos.',
  shares_mismatch: 'El reparto no suma el total.',
  bad_shares: 'El reparto no es válido.',
  bad_amount: 'El importe no es válido.',
  forbidden: 'No tienes acceso a este piso.',
  no_session: 'No se ha podido iniciar sesión.',
  not_found: 'Ese gasto ya no existe.',
};

function fail(error) {
  const msg = error?.message ?? String(error);
  const key = Object.keys(ERRORS).find((k) => msg.includes(k));
  if (key) throw new Error(ERRORS[key]);
  if (/failed to fetch|network|load failed/i.test(msg)) throw new Error('Sin conexión. Inténtalo de nuevo.');
  if (msg.includes('members_name_uq')) throw new Error('Ya hay alguien con ese nombre.');
  if (msg.includes('violates foreign key')) throw new Error('No se puede: hay gastos que dependen de esto.');
  throw new Error(msg);
}

function createSupabaseApi() {
  const sb = createClient(URL_, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'piso-auth' },
  });
  const ok = ({ data, error }) => (error ? fail(error) : data);
  const rpc = async (fn, args) => ok(await sb.rpc(fn, args));

  return {
    async init() {
      const { data } = await sb.auth.getSession();
      if (data.session) return data.session.user.id;
      const res = await sb.auth.signInAnonymously();
      if (res.error) fail(res.error);
      return res.data.user.id;
    },

    async myHouseholds() {
      return ok(await sb.from('member_devices').select('household_id, member_id').order('created_at'));
    },

    createHousehold: (name, member) => rpc('create_household', { p_name: name, p_member: member }),
    preview: (code) => rpc('household_preview', { p_code: code }),
    join: (code, memberId, name) =>
      rpc('join_household', { p_code: code, p_member_id: memberId ?? null, p_name: name ?? null }),
    leave: (h) => rpc('leave_household', { p_household: h }),
    renameHousehold: (h, name) => rpc('rename_household', { p_household: h, p_name: name }),
    setMemberActive: (id, active) => rpc('set_member_active', { p_member: id, p_active: active }),

    async load(h) {
      const since = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
      const [household, members, items, expenses, activity, events, done] = await Promise.all([
        sb.from('households').select('*').eq('id', h).maybeSingle(),
        sb.from('members').select('*').eq('household_id', h).order('created_at'),
        sb.from('shopping_items').select('*').eq('household_id', h).order('created_at'),
        sb
          .from('expenses')
          .select('*, shares:expense_shares(member_id, share_cents)')
          .eq('household_id', h)
          .order('spent_on', { ascending: false })
          .order('created_at', { ascending: false }),
        sb.from('activity').select('*').eq('household_id', h).order('id', { ascending: false }).limit(80),
        sb.from('events').select('*, assignees:event_assignees(member_id, position)').eq('household_id', h),
        sb.from('event_done').select('event_id, occurs_on, done_by').eq('household_id', h).gte('occurs_on', since),
      ]);
      return {
        household: ok(household),
        members: ok(members),
        items: ok(items),
        expenses: ok(expenses),
        activity: ok(activity),
        events: ok(events),
        done: ok(done),
      };
    },

    async addItem(h, name, note, me) {
      return ok(
        await sb
          .from('shopping_items')
          .insert({ household_id: h, name, note: note || null, added_by: me })
          .select()
          .single(),
      );
    },
    async setItemDone(id, done, me) {
      ok(
        await sb
          .from('shopping_items')
          .update({ done, done_by: done ? me : null, done_at: done ? new Date().toISOString() : null })
          .eq('id', id),
      );
    },
    async deleteItem(id) {
      ok(await sb.from('shopping_items').delete().eq('id', id));
    },
    async clearDone(h) {
      ok(await sb.from('shopping_items').delete().eq('household_id', h).eq('done', true));
    },

    saveExpense: (e) =>
      rpc('save_expense', {
        p_household: e.household_id,
        p_id: e.id ?? null,
        p_title: e.title,
        p_amount_cents: e.amount_cents,
        p_paid_by: e.paid_by,
        p_spent_on: e.spent_on,
        p_kind: e.kind ?? 'expense',
        p_shares: e.shares,
      }),
    async deleteExpense(id) {
      ok(await sb.from('expenses').delete().eq('id', id));
    },

    saveEvent: (e) =>
      rpc('save_event', {
        p_household: e.household_id,
        p_id: e.id ?? null,
        p_kind: e.kind,
        p_title: e.title,
        p_notes: e.notes ?? '',
        p_starts_on: e.starts_on,
        p_start_time: e.start_time || null,
        p_freq: e.freq,
        p_every: e.every,
        p_until: e.until || null,
        p_rotate: e.rotate,
        p_assignees: e.assignees,
      }),
    async deleteEvent(id) {
      ok(await sb.from('events').delete().eq('id', id));
    },
    async setTaskDone(h, eventId, date, done, me) {
      const q = sb.from('event_done');
      ok(
        done
          ? await q.upsert(
              { event_id: eventId, occurs_on: date, household_id: h, done_by: me },
              { onConflict: 'event_id,occurs_on', ignoreDuplicates: true },
            )
          : await q.delete().eq('event_id', eventId).eq('occurs_on', date),
      );
    },

    // Avisa (cb) cada vez que algo del piso cambia en el servidor.
    subscribe(h, cb) {
      const tables = ['shopping_items', 'expenses', 'expense_shares', 'activity', 'members', 'events', 'event_assignees', 'event_done'];
      let ch = sb.channel(`house-${h}`, { config: { broadcast: { self: false } } });
      for (const table of tables) {
        ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${h}` }, cb);
      }
      ch = ch
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'households', filter: `id=eq.${h}` }, cb)
        // Los borrados no siempre pasan el filtro: además nos avisamos entre clientes.
        .on('broadcast', { event: 'changed' }, cb)
        .subscribe();
      return {
        ping: () => ch.send({ type: 'broadcast', event: 'changed', payload: {} }).catch(() => {}),
        close: () => sb.removeChannel(ch),
      };
    },
  };
}

export const api = !isConfigured ? null : isDemo ? createDemoApi() : createSupabaseApi();
