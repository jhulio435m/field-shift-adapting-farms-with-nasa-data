# Plan Técnico 001: Arquitectura Híbrida (Motor Geo-Agro NASA + Kusi Kusi)

## 1. Decisiones de Arquitectura

Se adopta una **arquitectura híbrida desacoplada en 3 capas**:

1. **Motor Geo-Agro NASA (`backend/`, Python + FastAPI):**
   - Responsable de la ingesta de datos climáticos/satelitales, cálculo de indicadores agroclimáticos, comparación de ≥ 3 estrategias de rotación y simulación de escenarios.
   - Expone contrato OpenAPI (`/openapi.json`) consumible tanto por el frontend web como por **Kusi Kusi** (Rust).
2. **Interfaz Web Mapa Primero y Gemelo Digital (`frontend/`):**
   - **Sesión invitado silenciosa (`POST /v1/onboarding/guest`):** Al abrir la aplicación web no se solicita nombre ni teléfono; el frontend realiza un bootstrap (`GET /v1/me` y, si no existe sesión, `POST /v1/onboarding/guest`) creando una identidad local anónima (`"Agricultor local"`) con cookie `HttpOnly` persistente de 30 días (0 parcelas iniciales) y protección CSRF.
   - **Flujo Mapa Primero (Map-First):** El mapa interactivo **Leaflet** con capas globales de **NASA GIBS** (MODIS/VIIRS NDVI, GPM precipitación, SMAP humedad, LST), OpenStreetMap/Esri y geolocalización OSS (`leaflet.locatecontrol`) aparece como primer bloque principal. Con 0 parcelas se muestran acciones directas (*"Dibuja tu parcela"* y *"Usar mi ubicación"*). Trazar el polígono o confirmar la ubicación (~1 ha editable) envía la geometría al formulario mínimo debajo del mapa (nombre autogenerado, semilla/cultivo, `planting_date` con derivación de `planting_month` y régimen de riego).
   - **Visor Gemelo Digital 3D (`React Three Fiber + drei`):** Carga diferida en `frontend/src/three/` con el polígono real extruido, capas de suelo SMAP (superficial 0–5 cm y radical 0–100 cm), pendiente SRTM, cultivos instanciados e iluminación/partículas climáticas estacionales, con fallback si WebGL no está disponible.
   - Selector de modo **Vista Agricultor / Vista Técnica**, simulador móvil de **Kusi Kusi** y escenarios climáticos.
3. **Integración con Kusi Kusi (`/home/blink/kusi-kusi`):**
   - Kusi Kusi sigue siendo el propietario del registro real, la identidad verificada por WhatsApp/Telegram, los canales y la respuesta de IA. Field Shift expone hechos y estrategias orientativas en `/v1/kusi/capability`; la sesión invitado local solo aísla parcelas en el navegador y no reemplaza la prueba de identidad de Kusi Kusi.
   - El asistente debe descubrir la capacidad autorizada, consultar los datos estructurados y redactar en lenguaje cotidiano con cifras y fuente. Si faltan datos NASA, comunica la falta de información y pide reintentar. Nunca presenta el índice orientativo como probabilidad ni confirma siembra sin revisión local.
   - Los endpoints `/v1/onboarding/start`, `/v1/onboarding/confirm`, `/v1/onboarding/claim` y `/v1/onboarding/demo` permanecen activos para vinculación real con Kusi Kusi o demos guiadas. Una prueba HMAC de Kusi Kusi, basada en el remitente WhatsApp ya verificado, habilita un código de acceso de un solo uso canjeado por una cookie `HttpOnly` con CSRF.
   - Field Shift guarda perfiles y hasta veinte parcelas por perfil en SQLite local (incluyendo `polygon_json`, `area_ha`, `planting_date` y `planting_month`). Falta conectar el emisor real de esa prueba en Kusi Kusi.

## 2. Datasets Globales Utilizados (MVP)
- **NASA POWER API** (`power.larc.nasa.gov`): Series climatológicas mensuales globales (`T2M`, `T2M_MIN`, `T2M_MAX`, `PRECTOTCORR`, `RH2M`, `ALLSKY_SFC_SW_DWN`).
- **NASA GIBS WMTS** (`gibs.earthdata.nasa.gov`): Capas visuales globales en el mapa (vegetación NDVI, precipitación GPM, temperatura superficial).
- **Contexto de Vacíos Locales:** Propiedades finas de suelo (pH, textura exacta, compactación) y precios locales de mercado se marcan explícitamente como `information_gaps` para validación local.

## 3. Contratos API

- `GET /health` -> Estado del servicio y conectividad.
- `POST /v1/parcel/diagnose` -> Diagnóstico agroclimático de `(lat, lon)` con indicadores de estrés hídrico, térmico, heladas y suelo desnudo.
- `POST /v1/rotations/compare` -> Compara la rotación actual contra alternativas adaptadas a riego y prioridades del agricultor.
- `POST /v1/scenarios/simulate` -> Recalcula vulnerabilidad y ranking de rotaciones bajo delta de lluvia (`%`) y temperatura (`°C`).
