# Spec 003: Cuenta y datos personales — P0

## 1. Contexto
La spec 002 dejó cuentas reales, pero un producto que guarda datos de agricultores necesita
lo básico de una cuenta: recuperar el acceso, cambiar la contraseña, editar el perfil, y que
la persona pueda **ver, llevarse y borrar sus datos**. En Perú esto es obligatorio por la
**Ley 29733 de Protección de Datos Personales** (consentimiento informado y derechos ARCO:
acceso, rectificación, cancelación y oposición). Es la primera pregunta de un jurado de
startups cuando ve "datos de agricultores".

**Decisiones (2026-12-10):** correo por **SMTP genérico**; idioma por defecto **español**.

## 2. Requerimientos funcionales
- **RF-C01 Olvidé mi contraseña:** `POST /v1/auth/password/forgot {email}` siempre responde
  200 (no revela si el email existe). Si existe, envía un enlace
  `{PUBLIC_BASE_URL}/?reset=<token>` válido **30 minutos y de un solo uso**. Máximo 3 envíos
  por email por hora.
- **RF-C02 Restablecer:** `POST /v1/auth/password/reset {token, password}` fija la nueva
  contraseña, **cierra todas las sesiones** anteriores e inicia una nueva.
- **RF-C03 Cambiar contraseña** (con sesión): `POST /v1/account/password {current, new}`.
  Una cuenta solo-Google puede crear contraseña sin `current`.
- **RF-C04 Editar perfil:** `PUT /v1/account {name}` (rectificación).
- **RF-C05 Exportar mis datos:** `GET /v1/account/export` descarga un JSON con perfil,
  configuración del bot, parcelas y análisis guardados (acceso).
- **RF-C06 Eliminar cuenta:** `DELETE /v1/account {email}` (confirmación escribiendo el email)
  borra análisis, parcelas y la cuenta, y cierra la sesión (cancelación). Irreversible.
- **RF-C07 Consentimiento:** el registro exige aceptar la **Política de privacidad**
  (casilla obligatoria); se guarda `privacy_accepted_at`. La política se ve sin sesión en
  `/privacidad` y enlazada desde la pantalla de acceso y el menú de cuenta.
- **RF-C09 Varias sesiones:** cada dispositivo tiene su propia sesión (tabla `sessions`);
  iniciar sesión en el celular ya no cierra la del laptop. Cerrar sesión solo cierra ese
  dispositivo; restablecer la contraseña los cierra todos y cambiarla cierra los demás.
- **RF-C08 UI:** en la pantalla de acceso, enlace "¿Olvidaste tu contraseña?" y formulario de
  nueva contraseña cuando la URL trae `?reset=`. En la barra lateral, el bloque de usuario abre
  "Mi cuenta" (diálogo Radix) con: nombre, contraseña, exportar, eliminar, privacidad.

## 3. Requerimientos no funcionales
- Tokens de restablecimiento: 32 bytes aleatorios; en la base solo su SHA-256.
- Correo: `SMTP_HOST`, `SMTP_PORT` (587, STARTTLS), `SMTP_USER`, `SMTP_PASSWORD`,
  `SMTP_FROM`. Sin `SMTP_HOST` el enlace se escribe en el log del servidor (solo desarrollo).
  Un fallo del SMTP no revela nada al usuario y queda en el log.
- Correos bilingües (es/en según el idioma de la cuenta), texto plano.

## 4. Fuera de alcance (siguiente iteración)
- Verificación del email al registrarse (no bloqueante, con insignia "verificado").
- Autenticación en dos pasos.

## 5. Criterios de aceptación
1. "¿Olvidaste tu contraseña?" → llega el correo (o aparece en el log en local) → el enlace
   abre el formulario → la nueva contraseña funciona y la anterior no; el enlace no sirve dos veces.
2. Tras restablecer, una sesión abierta en otro navegador queda cerrada.
3. Exportar descarga un JSON con las parcelas de la cuenta y nada de otras cuentas.
4. Eliminar cuenta → `GET /v1/me` da 401 y el email se puede registrar de nuevo desde cero.
5. No se puede crear cuenta sin aceptar la política de privacidad.
