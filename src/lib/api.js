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
  too_many: 'Has apuntado demasiadas ausencias. Borra alguna antigua.',
  absences_check: 'Revisa las fechas: el final no puede ser antes del inicio ni durar más de un año.',
  member_protected: 'Esa persona tiene su cuenta guardada con Google: solo puede entrar con su Google.',
  identity_already_exists: 'Esa cuenta de Google ya está en uso en Piso.',
  manual_linking_disabled: 'Falta activar la vinculación de cuentas en Supabase.',
  provider_disabled: 'El acceso con Google aún no está configurado.',
  'provider is not enabled': 'El acceso con Google aún no está configurado.',
  too_many_households: 'Este dispositivo ya está en demasiados pisos.',
  shares_mismatch: 'El reparto no suma el total.',
  bad_shares: 'El reparto no es válido.',
  bad_amount: 'El importe no es válido.',
  forbidden: 'No tienes acceso a este piso.',
  no_session: 'No se ha podido iniciar sesión.',
  not_found: 'Ese gasto ya no existe.',
};

export function authErrorText(code) {
  return ERRORS[code] ?? 'No se ha podido entrar con Google.';
}

function fail(error) {
  const msg = `${error?.code ?? ''} ${error?.message ?? String(error)}`.trim();
  const key = Object.keys(ERRORS).find((k) => msg.includes(k));
  if (key) throw new Error(ERRORS[key]);
  if (/failed to fetch|network|load failed/i.test(msg)) throw new Error('Sin conexión. Inténtalo de nuevo.');
  if (msg.includes('members_name_uq')) throw new Error('Ya hay alguien con ese nombre.');
  if (msg.includes('violates foreign key')) throw new Error('No se puede: hay gastos que dependen de esto.');
  throw new Error(error?.message ?? msg);
}

const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
// Dentro de la app Android, Google no deja iniciar sesión en la propia ventana:
// se abre el navegador del móvil y vuelve a la app por este enlace.
const NATIVE_REDIRECT = 'es.zeuscabanas.piso://auth';
const CLAIMS = 'piso-claims';

function createSupabaseApi() {
  const sb = createClient(URL_, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'piso-auth', flowType: 'pkce' },
  });
  const ok = ({ data, error }) => (error ? fail(error) : data);
  const rpc = async (fn, args) => ok(await sb.rpc(fn, args));

  // Si la vuelta de Google trae un error, viene en la URL
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  let authError = params.get('error_code') || params.get('error');
  if (authError) history.replaceState(null, '', location.pathname);

  const oauth = () => ({
    redirectTo: isNative ? NATIVE_REDIRECT : location.origin + location.pathname,
    skipBrowserRedirect: isNative,
  });
  const openIfNative = (res) => {
    if (res.error) fail(res.error);
    if (isNative && res.data?.url) window.open(res.data.url, '_blank');
  };

  // Antes de cambiar de usuario se apunta en qué pisos está este dispositivo,
  // para volver a entrar en ellos con la cuenta de Google.
  const rememberClaims = async () => {
    const [devices, houses] = await Promise.all([
      sb.from('member_devices').select('household_id, member_id'),
      sb.from('households').select('id, join_code'),
    ]);
    const codes = Object.fromEntries((houses.data ?? []).map((h) => [h.id, h.join_code]));
    const claims = (devices.data ?? []).map((d) => ({ code: codes[d.household_id], member_id: d.member_id }));
    localStorage.setItem(CLAIMS, JSON.stringify(claims.filter((c) => c.code)));
  };
  const applyClaims = async (user) => {
    const raw = localStorage.getItem(CLAIMS);
    if (!raw || user.is_anonymous) return;
    localStorage.removeItem(CLAIMS);
    for (const c of JSON.parse(raw)) {
      await sb.rpc('join_household', { p_code: c.code, p_member_id: c.member_id, p_name: null });
    }
  };

  return {
    async init() {
      const { data } = await sb.auth.getSession();
      if (data.session) {
        await applyClaims(data.session.user);
        return data.session.user.id;
      }
      const res = await sb.auth.signInAnonymously();
      if (res.error) fail(res.error);
      return res.data.user.id;
    },

    // { email | null, authError | null }. email = cuenta de Google vinculada.
    async account() {
      const { data } = await sb.auth.getUser();
      const u = data?.user;
      const err = authError;
      authError = null;
      // Los botones de Google solo se enseñan si el proyecto lo tiene configurado
      let enabled = false;
      try {
        const res = await fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: KEY } });
        enabled = Boolean((await res.json()).external?.google);
      } catch {}
      return { email: u && !u.is_anonymous ? (u.email ?? 'Google') : null, authError: err, enabled };
    },
    // Añade Google a la sesión actual: mismos pisos, ahora recuperables.
    async linkGoogle() {
      openIfNative(await sb.auth.linkIdentity({ provider: 'google', options: oauth() }));
    },
    // Entra con una cuenta de Google que ya existe (móvil nuevo).
    async signInGoogle() {
      await rememberClaims().catch(() => {});
      openIfNative(await sb.auth.signInWithOAuth({ provider: 'google', options: oauth() }));
    },
    // Vuelta desde el navegador en la app Android
    async finishNativeSignIn(url) {
      const code = new URL(url).searchParams.get('code');
      if (!code) return false;
      ok(await sb.auth.exchangeCodeForSession(code));
      return true;
    },
    async signOut() {
      await sb.auth.signOut();
    },

    async myHouseholds() {
      return ok(await sb.from('member_devices').select('household_id, member_id').order('created_at'));
    },

    createHousehold: (name, member) => rpc('create_household', { p_name: name, p_member: member }),
    preview: (code) => rpc('household_preview', { p_code: code }),
    join: (code, memberId, name) =>
      rpc('join_household', { p_code: code, p_member_id: memberId ?? null, p_name: name ?? null }),
    leave: (h) => rpc('leave_household', { p_household: h }),
    setMyAvatar: (h, data) => rpc('set_my_avatar', { p_household: h, p_data: data }),
    async loadAvatars(ids) {
      if (!ids.length) return [];
      return ok(await sb.from('member_avatars').select('member_id, data').in('member_id', ids));
    },
    renameMe: (h, name) => rpc('rename_me', { p_household: h, p_name: name }),
    rotateCode: (h) => rpc('rotate_join_code', { p_household: h }),
    renameHousehold: (h, name) => rpc('rename_household', { p_household: h, p_name: name }),
    setMemberActive: (id, active) => rpc('set_member_active', { p_member: id, p_active: active }),

    async load(h) {
      const since = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
      const [household, members, items, expenses, activity, events, done, absences] = await Promise.all([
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
        sb.from('absences').select('*').eq('household_id', h).gte('ends_on', since).order('starts_on'),
      ]);
      return {
        household: ok(household),
        members: ok(members),
        items: ok(items),
        expenses: ok(expenses),
        activity: ok(activity),
        events: ok(events),
        done: ok(done),
        absences: ok(absences),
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

    // Días que no vas a estar. El servidor la apunta siempre a tu nombre.
    async saveAbsence(a) {
      const row = { starts_on: a.starts_on, ends_on: a.ends_on, note: a.note || null };
      ok(
        a.id
          ? await sb.from('absences').update(row).eq('id', a.id)
          : await sb.from('absences').insert({ ...row, household_id: a.household_id, member_id: a.member_id }),
      );
    },
    async deleteAbsence(id) {
      ok(await sb.from('absences').delete().eq('id', id));
    },

    // Avisa (cb) cada vez que algo del piso cambia en el servidor.
    subscribe(h, cb) {
      const tables = ['shopping_items', 'expenses', 'expense_shares', 'activity', 'members', 'events', 'event_assignees', 'event_done', 'absences'];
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
