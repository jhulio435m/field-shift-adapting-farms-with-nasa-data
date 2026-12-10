# Spec 005: Métricas de impacto — P1 (propuesta)

## Por qué
Una competencia de **startups de impacto** evalúa tracción e impacto medible, no solo
tecnología. Hoy no podemos responder "¿cuántos agricultores, cuántas hectáreas, cuántas
decisiones?" con datos del propio producto.

## Requerimientos
- **RF-M01:** Registrar eventos anónimos en SQLite (sin texto libre ni coordenadas exactas):
  `account_created`, `parcel_created` (ha, región a 1 decimal), `analysis_run`,
  `rotation_compared`, `bot_message`, `alert_sent`.
- **RF-M02:** Panel interno `/v1/admin/metrics` (solo cuentas con rol `admin`): usuarios
  activos 7/30 días, hectáreas bajo análisis, análisis por semana, regiones, retención semana 1.
- **RF-M03:** Contador público opcional en la pantalla de acceso ("X hectáreas analizadas con
  datos NASA") — solo agregados, nunca datos individuales.
- **RF-M04:** Encuesta de 1 pregunta tras un análisis: "¿Te ayudó a decidir?" (sí / no / aún no).

## Criterios
Las cifras del pitch salen del panel, no de estimaciones; ninguna métrica permite identificar
a una persona o una parcela.
