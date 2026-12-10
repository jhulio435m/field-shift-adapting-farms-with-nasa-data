# Spec 007: Despliegue y uso en campo — P2 (propuesta)

## Operación
- **RF-D01 Copias de seguridad:** copia diaria de SQLite (`sqlite3 .backup`) con 14 días de
  retención fuera del servidor; restauración probada y documentada.
- **RF-D02 Monitoreo:** errores del backend y del frontend en un servicio de errores; alerta si
  `/health` falla 3 veces seguidas.
- **RF-D03 Entorno de staging** con base propia para probar antes de la final.

## Campo (conectividad baja en zonas altoandinas)
- **RF-D04 PWA instalable:** manifiesto e ícono; el último análisis de cada parcela queda
  disponible sin conexión, con su fecha bien visible ("datos del 10 dic, sin conexión").
- **RF-D05 Mapa ligero:** opción de mapa sin imagen satelital para datos móviles.
- **RF-D06 Quechua:** revisión de los textos por un hablante de quechua wanka/sureño
  (hoy están marcados como traducción en revisión).

## IoT
- **RF-D07:** El panel de sensores hoy es **simulado** (está bien rotulado). Para la final:
  o se conecta un sensor real (humedad de suelo LoRa/ESP32) a una parcela piloto, o el panel
  se presenta explícitamente como hoja de ruta.
