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
