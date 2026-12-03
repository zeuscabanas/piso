import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const cacheKey = (h) => `piso-cache-${h}`;

function readCache(h) {
  try {
    const d = JSON.parse(localStorage.getItem(cacheKey(h)));
    // copias guardadas por versiones anteriores, sin calendario
    return d && { events: [], done: [], absences: [], ...d };
  } catch {
    return null;
  }
}

// Fotos de perfil: copia local por piso; solo se piden las que han cambiado.
async function withAvatars(h, members) {
  const key = `piso-avatars-${h}`;
  let cache = {};
  try {
    cache = JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {}
  const wanted = members.filter((m) => m.avatar_at && cache[m.id]?.at !== m.avatar_at);
  if (wanted.length) {
    try {
      const rows = await api.loadAvatars(wanted.map((m) => m.id));
      for (const r of rows) cache[r.member_id] = { at: members.find((m) => m.id === r.member_id).avatar_at, data: r.data };
    } catch {}
  }
  for (const id of Object.keys(cache)) {
    if (!members.find((m) => m.id === id)?.avatar_at) delete cache[id];
  }
  try {
    localStorage.setItem(key, JSON.stringify(cache));
  } catch {}
  return members.map((m) => ({ ...m, avatar: (m.avatar_at && cache[m.id]?.data) || null }));
}

// Carga los datos del piso, los mantiene sincronizados en tiempo real y
// guarda una copia local para que la lista se vea aunque no haya cobertura.
export function useHouse(h, me, { onToast, onLost }) {
  const [data, setData] = useState(() => readCache(h));
  const [offline, setOffline] = useState(false);
  const sub = useRef(null);
  const timer = useRef(null);
  const lastActivity = useRef(null);
  const cb = useRef({ onToast, onLost });
  cb.current = { onToast, onLost };

  const refresh = useCallback(async () => {
    try {
      const fresh = await api.load(h);
      if (!fresh.household) return cb.current.onLost?.();
      fresh.members = await withAvatars(h, fresh.members);
      const top = fresh.activity[0]?.id ?? 0;
      if (lastActivity.current !== null) {
        const news = fresh.activity.filter((a) => a.id > lastActivity.current && a.member_id !== me);
        if (news.length) cb.current.onToast?.({ activity: news[0], more: news.length - 1, members: fresh.members });
      }
      lastActivity.current = top;
      setData(fresh);
      setOffline(false);
      try {
        localStorage.setItem(cacheKey(h), JSON.stringify(fresh));
      } catch {}
    } catch {
      setOffline(true);
    }
  }, [h, me]);

  const refreshSoon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(refresh, 150);
  }, [refresh]);

  useEffect(() => {
    lastActivity.current = null;
    setData(readCache(h));
    refresh();
    sub.current = api.subscribe(h, refreshSoon);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearTimeout(timer.current);
      sub.current?.close();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [h, refresh, refreshSoon]);

  // Ejecuta un cambio, refresca y avisa al resto. Devuelve true si salió bien.
  const act = useCallback(
    async (fn, optimistic) => {
      if (optimistic) setData((d) => (d ? optimistic(d) : d));
      try {
        await fn();
        sub.current?.ping();
        await refresh();
        return true;
      } catch (e) {
        cb.current.onToast?.({ error: e.message });
        refresh();
        return false;
      }
    },
    [refresh],
  );

  return { data, offline, act, refresh };
}
