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

const updateSW = registerSW({
  onNeedRefresh() {
    needRefresh = true;
    emit();
  },
  onRegisteredSW(_url, r) {
    if (!r) return;
    registration = r;
    setInterval(lookForUpdate, CHECK_EVERY);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') lookForUpdate();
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
