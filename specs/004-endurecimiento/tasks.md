# Tasks 004: Endurecimiento

- [x] T1 `FORWARDED_ALLOW_IPS` con redes privadas de Docker → cookie `Secure` detrás del proxy (verificado en Docker)
- [x] T2 `ratelimit.py`: 30/min por IP en contrato público, 20/min en auth, 429 + `Retry-After`
- [x] T3 Contenedor sin root (uid 10001), uvicorn directo desde `.venv`
- [x] T4 Cabeceras de seguridad
- [x] T5 Español por defecto (`lang="es"`, idioma inicial y del bot)
- [x] T6 Recorrido de la spec 001 actualizado
- [ ] T7 Producción: volumen existente creado por root → `docker compose run --rm --user root field-shift chown -R 10001:10001 /app/data` una vez antes de actualizar
