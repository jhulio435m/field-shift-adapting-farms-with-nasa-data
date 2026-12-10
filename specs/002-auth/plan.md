# Plan 002: Autenticación

## Datos (SQLite, `onboarding.connect()`)
La cuenta reutiliza la tabla `farmers` (ya tiene sesión, CSRF, bot y relación con
`parcels`). Migración aditiva en `connect()`:

| Columna | Tipo | Uso |
|---|---|---|
| `email` | TEXT, índice único parcial (`WHERE email IS NOT NULL`) | login, minúsculas |
| `password_hash` | TEXT | `scrypt$n$r$p$salt$hash` (base64) |
| `google_sub` | TEXT, índice único parcial | vínculo Google |

Cuentas nuevas: `phone_digest`/`phone_last4` = `''`, `verified_at` = ahora.

## Backend — `backend/app/auth.py`
- `hash_password`, `verify_password` (scrypt, `hmac.compare_digest`).
- `register(name, email, password)`, `login(email, password)`, `login_google(sub, email, name)`
  → `(token, csrf)` vía `_issue_session(db, farmer_id)` (TTL 7 días).
- Limitador en memoria de intentos fallidos por email (10 / 15 min).
- Google: `google_enabled()`, `google_authorize_url(redirect_uri)` → (url, state, verifier),
  `google_exchange(code, verifier, redirect_uri)` → userinfo (token endpoint + userinfo
  endpoint por TLS con httpx).

## Backend — `main.py`
| Método | Ruta | Notas |
|---|---|---|
| GET | `/v1/auth/providers` | `{password: true, google: bool}` |
| POST | `/v1/auth/register` | 201, cookie + `{csrf}`; 409 duplicado |
| POST | `/v1/auth/login` | cookie + `{csrf}`; 401 genérico; 429 |
| POST | `/v1/auth/logout` | alias de `/v1/onboarding/logout` |
| GET | `/v1/auth/google/start` | 302 a Google; cookie `fs_oauth` |
| GET | `/v1/auth/google/callback` | 302 a `/` o `/?auth_error=google` |

`redirect_uri` = `GOOGLE_REDIRECT_URI` o `{PUBLIC_BASE_URL|base del request}/v1/auth/google/callback`.
`/v1/onboarding/guest` → 410. `/v1/onboarding/demo` → exige sesión y siembra en esa cuenta.
`/v1/me` agrega `email` y `auth_methods`.

## Frontend
- `src/workspace/AuthScreen.tsx`: tarjeta con pestañas Iniciar sesión / Crear cuenta,
  botón Google (si `providers.google`), selector de idioma, errores en línea.
- `useWorkspace.bootstrapSession`: ya no crea invitados; sin perfil → `profile = null`.
  `handleLogout` reemplaza `handleNewSession`.
- `App.tsx`: sin perfil y sin carga → `<AuthScreen/>` a pantalla completa (sin barra lateral).
- `WorkspaceSidebar`: bloque de usuario (nombre/email) + botón "Cerrar sesión".
- `api.ts`: `fetchAuthProviders`, `registerAccount`, `loginAccount`.

## Configuración (`.env.example`, `compose.yaml`)
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PUBLIC_BASE_URL` (p. ej. `http://127.0.0.1:8000`).
En Google Cloud Console → Credenciales → ID de cliente OAuth (Aplicación web), URI de
redirección autorizado: `http://127.0.0.1:8000/v1/auth/google/callback`.

## Pruebas (`backend/tests/test_auth.py`)
Registro, duplicado, login correcto/incorrecto, rate limit, logout, 401 sin sesión, guest 410,
demo dentro de la cuenta, Google con `httpx` simulado (crear, vincular por email, state inválido).
Las pruebas existentes que usan `/v1/onboarding/demo` o `start_guest` se ajustan para registrar
una cuenta antes.
