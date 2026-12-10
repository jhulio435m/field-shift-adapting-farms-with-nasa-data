# Spec 004: Endurecimiento para producción — P0

## 1. Hallazgos (revisión 2026-12-10)
| # | Problema | Impacto real |
|---|---|---|
| H1 | Uvicorn no lee `X-Forwarded-Proto`; detrás del proxy HTTPS `request.url.scheme` es `http` | La cookie de sesión sale **sin `Secure`** en producción, y el `redirect_uri` de Google se arma con `http://` |
| H2 | `/v1/parcel/diagnose`, `/v1/rotations/compare`, `/v1/scenarios/simulate`, `/v1/alerts/check`, `/v1/kusi/capability` son públicos y **sin límite** | Cualquiera puede usar el servidor como proxy gratuito de NASA POWER/Open-Meteo y agotar sus cuotas → la app se cae para los agricultores |
| H3 | El contenedor corre como **root** | Un fallo en una dependencia da control total del contenedor |
| H4 | Sin cabeceras de seguridad (CSP mínima, `X-Frame-Options`, `Referrer-Policy`, `X-Content-Type-Options`) | Clickjacking de la pantalla de acceso; filtrado de `?reset=` por Referer |
| H5 | `<html lang="en">` y la app abre en inglés | Lectores de pantalla y jurado peruano reciben inglés |
| H6 | La spec 001 describe un acceso por WhatsApp que la web ya no usa | Documentación contradictoria con 002 |

## 2. Requerimientos
- **RF-H01:** Uvicorn con `FORWARDED_ALLOW_IPS` (por defecto loopback y redes privadas de Docker: `10/8`, `172.16/12`, `192.168/16`).
- **RF-H02:** Límite por IP en los endpoints públicos de contrato: **30 solicitudes/minuto**
  (ventana deslizante en memoria; 429 con `Retry-After`). Las rutas con sesión no cambian.
  `/v1/auth/login|register|password/*` también: 20/min por IP. Las IP de loopback y privadas
  (servicios propios como YachaBot/Kusi en la red de Docker) no se limitan. Configurable con
  `PUBLIC_RATE_LIMIT_PER_MIN`.
- **RF-H03:** El contenedor corre con un usuario sin privilegios (`app`, uid 10001) dueño de `/app/data`.
- **RF-H04:** Middleware con `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` (solo el dominio sale del sitio; OpenStreetMap
  bloquea los mosaicos si no recibe el origen — `same-origin` rompió el mapa en la prueba),
  `Permissions-Policy: geolocation=(self), microphone=(self)`.
- **RF-H05:** Español por defecto (`lang="es"`, idioma inicial `es`); se recuerda la elección.
- **RF-H06:** Actualizar el recorrido de la spec 001 a la spec 002 (cuenta web) y dejar
  WhatsApp/Telegram como canal de alertas y conversación, no de acceso.

## 3. Fuera de alcance
- Copias de seguridad automáticas de SQLite (spec 007, despliegue).
- Monitoreo de errores (Sentry/GlitchTip) — spec 007.

## 4. Criterios de aceptación
1. Con `X-Forwarded-Proto: https`, el `Set-Cookie` de login incluye `Secure`.
2. La solicitud 31 al diagnóstico público en un minuto desde la misma IP recibe 429.
3. `docker compose exec field-shift id -u` ≠ 0 y la app sigue escribiendo en la base.
4. Las respuestas HTML llevan las cuatro cabeceras.
5. Un navegador sin preferencia guardada abre la app en español.
