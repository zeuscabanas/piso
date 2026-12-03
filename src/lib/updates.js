// Sistema de actualizaciones.
//  - Web/PWA: el service worker detecta una versión nueva y la app ofrece
//    actualizar (ver UpdateBanner).
//  - Android: el APK es una carcasa que carga la web publicada, así que recibe
//    las mismas actualizaciones. Solo si cambia la carcasa (apk.code en
//    package.json) se pide descargar un APK nuevo.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

export const APP_VERSION = __APP_VERSION__;
const CHECK_EVERY = 20 * 60 * 1000;

// Un único registro del service worker para toda la app
let needRefresh = false;
let registration = null;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const lookForUpdate = () => registration?.update().catch(() => {});

// Actualización sin preguntar: si la versión nueva aparece al abrir la app o
// con la app en segundo plano, se aplica sola. Solo si llega mientras la estás
// usando se enseña el aviso (para no cortar lo que estés escribiendo), y aun
// así se aplica sola en cuanto sales de la app.
const STARTED = Date.now();
const JUST_OPENED_MS = 20000;
const LAST_AUTO = 'piso-auto-update';

function applyQuietly() {
  // freno por si algo fallara: como mucho una recarga automática por minuto
  const last = Number(sessionStorage.getItem(LAST_AUTO) ?? 0);
  if (Date.now() - last < 60000) return false;
  sessionStorage.setItem(LAST_AUTO, String(Date.now()));
  updateSW(true);
  return true;
}

const updateSW = registerSW({
  onNeedRefresh() {
    const justOpened = Date.now() - STARTED < JUST_OPENED_MS;
    if ((justOpened || document.visibilityState === 'hidden') && applyQuietly()) return;
    needRefresh = true;
    emit();
  },
  onRegisteredSW(_url, r) {
    if (!r) return;
    registration = r;
    setInterval(lookForUpdate, CHECK_EVERY);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') lookForUpdate();
      else if (needRefresh) applyQuietly();
    });
  },
});

export function useAppUpdate() {
  const [checking, setChecking] = useState(false);
  const need = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => needRefresh,
  );
  const check = async () => {
    setChecking(true);
    await lookForUpdate();
    setTimeout(() => setChecking(false), 800);
  };
  return { needRefresh: need, apply: () => updateSW(true), check, checking };
}

// ¿Hay un APK más nuevo que el instalado? (solo dentro de la app Android)
export function useApkUpdate() {
  const [apk, setApk] = useState(null);
  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return;
    (async () => {
      try {
        const { App } = await import('@capacitor/app');
        const info = await App.getInfo();
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        const latest = await res.json();
        if (latest.apk?.code > Number(info.build)) setApk(latest.apk);
      } catch {}
    })();
  }, []);
  return apk;
}

// Versión cuyas novedades ya ha visto este dispositivo
const SEEN = 'piso-seen-version';
export const seenVersion = () => localStorage.getItem(SEEN);
export const markVersionSeen = () => localStorage.setItem(SEEN, APP_VERSION);
