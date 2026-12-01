# Piso

La compra y los gastos del piso, entre todos.

- **Inicio con widgets**: lo de hoy, la compra, tu saldo, lo próximo y las novedades de un vistazo.
- **Lista de la compra** compartida, sincronizada al momento entre todos los móviles.
- **Gastos** tipo Tricount: quién pagó, entre quién se reparte (a partes iguales o a medida), saldos y pagos para quedar en paz.
- **Calendario**: eventos y tareas, de un día o repetidos (cada día, semana, dos semanas o mes), para una persona, varias, todo el piso o por turnos.
- **Ausencias**: cada uno apunta los días que no va a estar y el calendario los pinta en su color.
- **Actividad**: quién ha añadido, comprado o pagado qué.
- **Sin cuentas**: se entra con el código del piso y tu nombre.
- **Actualizaciones**: la app avisa cuando hay versión nueva y enseña las novedades.

Todo corre en planes gratuitos: GitHub Pages (web), GitHub Actions (builds) y Supabase Free (datos).

## Descargar

- Web (iPhone, Android, ordenador): https://zeuscabanas.github.io/piso/
- APK Android: https://github.com/zeuscabanas/piso/releases/latest/download/piso.apk

## Cómo está montado

| Pieza | Dónde |
| --- | --- |
| Web instalable (PWA) | React + Vite, publicada en GitHub Pages por `.github/workflows/deploy.yml` |
| Datos y tiempo real | Supabase: `supabase/migrations/` |
| App Android | Carcasa de Capacitor que carga la web publicada; la compila `.github/workflows/android.yml` |

### Seguridad

Cada dispositivo abre una sesión anónima de Supabase y se une a un piso con su código
(`join_household`). Todas las tablas tienen RLS: solo ves y tocas los datos de los pisos a
los que tu dispositivo pertenece. Los gastos se guardan con `save_expense`, que comprueba
que el reparto suma el total. La clave `anon` de Supabase es pública por diseño.

Quien tenga el código del piso puede entrar: trátalo como la llave del grupo. Si se filtra o
alguien se va, cámbialo en la pestaña Piso (el anterior deja de servir) y marca a esa persona
como "Se ha ido" (sus dispositivos pierden el acceso).

Otras medidas: el servidor decide quién hizo cada cosa (no se puede apuntar algo a nombre de
otro), quien guarda su cuenta con Google no puede ser suplantado con el código, la actividad
registra cada dispositivo nuevo y no se puede borrar, los permisos de tabla son los mínimos
(`0004_hardening.sql`), la web lleva Content-Security-Policy y el APK no entra en copias de
seguridad del móvil.

## Desarrollo

```bash
npm install
npm run dev          # abre http://localhost:5173/?demo para probar sin backend
npm test             # tests del reparto y los saldos
```

Para usar Supabase en local, crea `.env.local`:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=...
```

En Supabase hay que tener activado **Authentication → Sign In / Providers → Allow anonymous sign-ins**.

### Entrar con Google (opcional)

Sirve para llevarte tus pisos a otro dispositivo. Los botones aparecen solos cuando está configurado:

1. Google Cloud Console → APIs y servicios → Credenciales → crear **ID de cliente de OAuth** (aplicación web) con
   URI de redirección `https://<proyecto>.supabase.co/auth/v1/callback`.
2. Supabase → Authentication → Sign In / Providers → **Google**: activar y pegar el ID de cliente y el secreto.
3. Supabase → Sign In / Providers → activar **Allow manual linking**.
4. Supabase → Authentication → URL Configuration: Site URL `https://zeuscabanas.github.io/piso/` y, en Redirect
   URLs, `https://zeuscabanas.github.io/piso/` y `es.zeuscabanas.piso://auth` (vuelta a la app Android).

## Publicar una versión nueva

1. Sube `version` en `package.json`.
2. Añade una entrada al principio de `src/changelog.js` con las novedades.
3. `git push` a `main`.

GitHub Actions publica la web. A quien tenga la app abierta le sale "Hay una versión nueva"
con el botón **Actualizar**, y después ve las novedades una vez. La app Android recibe lo
mismo porque carga la web publicada.

### APK nuevo (rara vez)

Solo hace falta si cambia la carcasa Android (icono, nombre, versión de Capacitor):

1. Sube `apk.code` en `package.json` y haz push.
2. Lanza el workflow **APK Android** (Actions → APK Android → Run workflow).

El APK queda en Releases como `piso.apk` y la app instalada avisa de que hay uno nuevo.
Se firma con la clave guardada en los secretos `ANDROID_KEYSTORE_B64` y
`ANDROID_KEYSTORE_PASSWORD`; hay que usar siempre la misma clave o Android no dejará
instalar la actualización encima de la anterior.

## Iconos

`python3 scripts/make-icons.py` regenera los PNG a partir de `public/icon.svg`.
