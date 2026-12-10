# Spec 009: Página de inicio pública — hecha

- `/` sin sesión muestra la página de inicio; con sesión, el espacio de trabajo.
- `/entrar` y `/registro` abren la pantalla de acceso en su modo; con sesión redirigen a `/`.
- Secciones: hero (finalista ISC UNCP), problema, cómo funciona (3 pasos), qué incluye,
  datos abiertos y honestidad, para quién (agricultores / instituciones), CTA final, pie con
  aviso de no afiliación con la NASA.
- Imágenes: **capturas reales** del producto (`frontend/public/landing/*.webp`, servidas en `/landing`).
- Sin cifras de tracción ni testimonios hasta tenerlos medidos (spec 005).
- Contacto institucional con `VITE_CONTACT_EMAIL` (si falta, el botón lleva a crear cuenta).
- La página tiene su propio contenedor de scroll: `html, body` usan `overflow: hidden` por el espacio de trabajo.
