# Tasks 003: Cuenta y datos personales

- [x] T1 Tabla `sessions` (una por dispositivo); columnas `privacy_accepted_at`, `reset_digest`, `reset_expires`
- [x] T2 `mailer.py` (SMTP STARTTLS/SSL; sin `SMTP_HOST` → log)
- [x] T3 Olvidé / restablecer contraseña (30 min, un uso, 3/h por email, cierra sesiones)
- [x] T4 `/v1/account`: nombre, contraseña, exportar JSON, eliminar
- [x] T5 Consentimiento obligatorio al registrarse; aviso bajo el botón de Google
- [x] T6 Página `/privacidad` (Ley 29733), contacto por `VITE_PRIVACY_CONTACT`
- [x] T7 `AuthScreen` (olvidé / nueva contraseña) y diálogo "Mi cuenta"
- [x] T8 Pruebas `tests/test_auth.py`
- [ ] T9 Configurar SMTP real y `VITE_PRIVACY_CONTACT` (equipo)
- [ ] T10 Revisión legal de la política e inscripción del banco de datos ante la ANPD (equipo)
