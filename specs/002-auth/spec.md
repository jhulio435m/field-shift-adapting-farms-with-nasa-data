# Spec 002: Autenticación de cuentas (email + contraseña y Google)

## 1. Contexto
Hasta la versión 1.1 la web creaba una **sesión de invitado automática** al abrirse
(`POST /v1/onboarding/guest`). Cualquier visitante obtenía un espacio de trabajo
desechable y sus parcelas se perdían al borrar la cookie. Para operar como producto
real, cada persona necesita una cuenta propia y persistente.

**Decisiones del equipo (2026-12-10):**
- Métodos: **email + contraseña** y **Google (OAuth 2.0 / OpenID Connect)**.
- **Todo detrás de login:** sin cuenta no se ve el mapa, el gemelo 3D ni el simulador.
  El demo por regiones se carga *dentro* de la cuenta del usuario.
- Alcance inmediato: funcionamiento **local** (Docker y `vite dev`), base de datos limpia.

## 2. Actores
1. **Usuario** (agricultor, agrónomo, jurado): crea cuenta, inicia y cierra sesión.
2. **Google**: proveedor de identidad opcional; solo se acepta un email verificado por Google.
3. **Kusi Kusi / YachaBot**: integración máquina-a-máquina; sus endpoints de contrato no cambian.

## 3. Requerimientos funcionales
- **RF-A01 Registro:** nombre (2–100), email válido, contraseña (8–128). Email único
  (sin distinguir mayúsculas). Al registrarse la sesión queda iniciada.
- **RF-A02 Inicio de sesión:** email + contraseña. Error genérico ("Email o contraseña
  incorrectos") que no revela si el email existe.
- **RF-A03 Google:** botón "Continuar con Google" visible solo si el servidor tiene
  `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. Flujo Authorization Code + PKCE + `state`.
  - Si el `sub` de Google ya está vinculado → inicia esa cuenta.
  - Si no, y existe una cuenta con el mismo email verificado → se vincula a ella.
  - Si no → crea una cuenta nueva (sin contraseña).
  - Un error vuelve a la pantalla de acceso con un mensaje, nunca a una página en blanco.
- **RF-A04 Cierre de sesión:** botón visible en la barra lateral; invalida la sesión en el
  servidor y vuelve a la pantalla de acceso.
- **RF-A05 Perfil:** `GET /v1/me` devuelve nombre, email y métodos vinculados
  (`password`, `google`) además de parcelas y configuración del bot.
- **RF-A06 Todo detrás de login:** sin sesión válida la web muestra solo la pantalla de
  acceso. Los endpoints con datos del usuario (`/v1/me`, `/v1/parcels*`, `/v1/bot/*`,
  `/v1/kusi/chat`, `/v1/kusi/transcribe`, `/v1/onboarding/demo`) responden 401.
- **RF-A07 Demo dentro de la cuenta:** `POST /v1/onboarding/demo` exige sesión y agrega las
  parcelas de la región elegida a la cuenta actual, sin cambiar su nombre ni identidad.
- **RF-A08 Sin invitados:** `POST /v1/onboarding/guest` responde 410.
- **RF-A09 Bilingüe:** todos los textos de la pantalla de acceso usan `tr(language, es, en)`.

## 4. Requerimientos no funcionales
- **Contraseñas:** solo se guarda un hash `scrypt` (n=2¹⁴, r=8, p=1, sal aleatoria de 16 bytes),
  comparado en tiempo constante. Nunca se registra ni se devuelve la contraseña.
- **Sesión:** token aleatorio de 32 bytes en cookie `field_shift_session` `HttpOnly`,
  `SameSite=Lax`, `Secure` bajo HTTPS, 7 días. En la base solo se guarda su SHA-256.
  Toda escritura exige el header `X-CSRF-Token` (mecanismo existente).
- **Fuerza bruta:** máximo 10 intentos fallidos por email en 15 minutos → 429.
- **OAuth:** `state` y `code_verifier` viajan en una cookie `HttpOnly` de 10 minutos;
  se rechaza el callback si `state` no coincide o el email no está verificado.
- **Sin dependencias nuevas:** `hashlib.scrypt` (stdlib) y `httpx` (ya presente).
- **Endpoints de contrato públicos (sin cambio):** `/v1/parcel/diagnose`,
  `/v1/rotations/compare`, `/v1/scenarios/simulate`, `/v1/alerts/check`,
  `/v1/kusi/capability`, webhooks de WhatsApp/Telegram y `/health`. Solo devuelven datos
  climáticos públicos de NASA, nunca datos de usuarios.

## 5. Criterios de aceptación
1. Con base limpia, abrir `http://127.0.0.1:8000` muestra la pantalla de acceso, no el mapa.
2. Crear cuenta → entra al mapa vacío; recargar la página mantiene la sesión.
3. Cerrar sesión → vuelve a la pantalla de acceso; `GET /v1/me` responde 401.
4. Iniciar sesión con la contraseña correcta recupera las mismas parcelas; con una incorrecta
   muestra el error genérico; el intento 11 en 15 min responde 429.
5. Registrar dos veces el mismo email (con distinta capitalización) → 409.
6. Con credenciales de Google configuradas, "Continuar con Google" vuelve al mapa con la
   cuenta creada o vinculada; sin credenciales el botón no aparece.
7. "Ver demo" agrega las parcelas de la región a la cuenta actual.
8. `cd backend && uv run pytest -q` y `cd frontend && npm run build` pasan.
