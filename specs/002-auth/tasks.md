# Tasks 002: Autenticación

- [x] T1 Migración `email`, `password_hash`, `google_sub` + índices únicos (`onboarding.connect`)
- [x] T2 `backend/app/auth.py`: hash scrypt, registro, login, rate limit, sesión 7 días
- [x] T3 Google OAuth (PKCE + state) en `auth.py` — probado con Google simulado; falta probar con credenciales reales
- [x] T4 Endpoints `/v1/auth/*` en `main.py`; `/v1/me` con email y métodos
- [x] T5 `/v1/onboarding/guest` → 410; `/v1/onboarding/demo` exige sesión
- [x] T6 `tests/test_auth.py` + ajustar pruebas existentes
- [x] T7 Frontend: `api.ts`, `AuthScreen.tsx`, `useWorkspace` sin invitados, `handleLogout`
- [x] T8 `App.tsx` gate de login; `WorkspaceSidebar` usuario + cerrar sesión
- [x] T9 `.env.example`, `compose.yaml`, README (sección Autenticación)
- [x] T10 Verificación: pytest, `npm run build`, Docker con volumen limpio, recorrido en navegador
