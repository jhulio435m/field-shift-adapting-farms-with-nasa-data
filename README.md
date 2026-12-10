# YACHA: Adapting Farms with NASA Data

> *YACHA* means "knowledge" in Quechua — technology that adapts to the farmer, not the other way around. (Formerly *Field Shift*; internal identifiers such as `FIELD_SHIFT_DB`, the `field_shift_session` cookie and the `field-shift` Docker service keep that name.)

Agricultural decision-support prototype for farmers exploring climate-resilient crop rotations. YACHA translates NASA satellite & agro-climatic observations into clear planting comparisons, scenario stress tests (normal climate vs. `-25%` drought), and accessible voice guidance.

## Languages

Spanish and English, plus machine-assisted Portuguese, French, Hindi and Swahili catalogs and chatbot responses. Southern Quechua (Cusco-Collao) is an experimental interface draft requiring native review; free-form Quechua chat and speech recognition are not enabled. Language catalogs load on demand, and language choice does not change the scientific evidence. See [language support and validation](docs/IDIOMAS.md).

## Data Sources & Simulation Transparency

- **30-year agro-climatology (historical baseline):** NASA POWER Agroclimatology API (`T2M`, `T2M_MIN`, `T2M_MAX`, `PRECTOTCORR`, `GWETTOP`, `GWETROOT`, `EVPTRNS`, `ALLSKY_SFC_SW_DWN`, `RH2M`). If NASA POWER is unavailable, the backend returns HTTP `503` instead of fabricating synthetic climate readings; the frontend falls back only to explicitly labeled **verified historical captures** saved earlier for continuity during demos.
- **20-year climate trend & soil correlation (2005–2024):** NASA POWER Monthly historical series (`_pearson_r` rain-to-root-moisture correlation and decade temperature slope).
- **Climate extremes & current anomalies (2005→last week):** NASA POWER Daily API (`PRECTOTCORR`, `T2M_MAX`, `T2M_MIN`, `GWETTOP`): heavy-rain days (≥20 mm, R20mm), heat-wave days (≥3 days above the local monthly P90), frost days (<0 °C), 2015–24 vs 2005–14 change, last-90-day rain and last-30-day soil-wetness anomalies vs the same window in 2005–2024. Missing values are reported as unavailable; extremes feed the rotation score (erosion and water pressure).
- **Dated vegetation pass:** Recent cloud-filtered Sentinel-2 L2A point NDVI (`<25%` cloud cover) displaying its exact observation date.
- **Map overlays (explicit mosaic dates):** NASA GIBS WMTS layers (GPM IMERG precipitation, SMAP L4 root-zone soil moisture, MODIS LST nighttime temp, MODIS NDVI 16-Day, MODIS Bands 7-2-1) with selectable dated mosaics (`2026-07-01`, `2026-02-15`, `2025-07-01`).
- **Terrain & 7-day forecast:** Copernicus DEM GLO-90 (ESA) slope (`%` and erosion risk) and 7-day ECMWF IFS 0.25° weather alerts, both served by Open-Meteo.
- **Soil wetness:** NASA POWER `GWETTOP` (0–5 cm) / `GWETROOT` (~0–100 cm), a 0–1 wetness index from the MERRA-2 reanalysis — not SMAP. SMAP L4 appears only as a dated GIBS map layer.
- **Background imagery (visual only, no analysis):** Esri World Imagery in the map and 3D view, Sentinel-2 cloudless © EOX as 3D fallback.
- **Kusi Kusi Mobile Simulator:** Local browser simulation (rule-grounded responses + Web Speech API audio) using the live NASA diagnosis computed by the backend.

### Water balance & temperature methodology (scientific validity)

Checked on 2026-11-15 against the NASA POWER daily API and physical limits; reproducible with the API calls in the code comments.

| Quantity | What we use | Why |
|---|---|---|
| Typical daily max/min temperature | `T2M ± T2M_RANGE/2` (climatology) | Climatology `T2M_MAX`/`T2M_MIN` are the **absolute** extremes of the period (Seville July: 45.7 °C vs 38.0 °C mean daily max). `T2M_RANGE` equals the mean daily range of the daily series; the derived max/min are within ~0.1 °C in warm months and up to ~1.1 °C cooler in cold months. |
| Frost-risk month / heat-stress month | Typical daily min ≤ 2 °C / typical daily max ≥ 31 °C or mean ≥ 26.5 °C | Thresholds are rule-based and **need agronomist review per crop**. Day counts of real frosts/heat waves are in the extremes panel (daily data). |
| Crop water demand | **ET₀, FAO-56 Penman-Monteith** (`app/et0.py`) from `RH2M`, `WS2M`, `PS`, `ALLSKY_SFC_SW_DWN`, `CLRSKY_SFC_SW_DWN`, temperatures | Unit-tested against FAO-56 Example 17 (5.72 mm/day). Annual ET₀ at demo sites: Seville 1,371 mm, Kansas 1,256, Punjab 1,663, Piura 2,054, Manaus 1,234 mm. |
| NASA POWER `EVPTRNS` | **Not used** | Declared MJ/m²/day, but neither MJ nor mm/day is consistent with physical limits: read as mm, Amazon ET exceeds rain (1.23×); read as MJ, semi-arid sites evaporate only 10–40 % of rain. |
| Climatic water balance | Rain − ET₀ | Standard aridity indicator: negative = rain does not cover a reference crop's demand. Crop demand would be Kc × ET₀ (not yet applied per crop stage). |
| Solar radiation | `ALLSKY_SFC_SW_DWN` ÷ 3.6 → kWh/m²/day | The AG community returns MJ/m²/day. |
| Risk probabilities | Share of 2005–2024 years in which each month had ≥1 frost day (<0 °C), <45 mm rain, ≥1 day ≥20 mm, ≥1 heat-wave day (NASA POWER daily) | Empirical frequency (e.g. Mantaro July frost 19/20 years); incomplete months are excluded, never filled. Not a forecast. |
| Mid-century projection | NASA **NEX-GDDP-CMIP6** (0.25°, bias-corrected), GFDL-ESM4 · MRI-ESM2-0 · IPSL-CM6A-LR, SSP2-4.5, 2041–2060 vs 1995–2014; monthly ΔTmax/ΔTmin (additive) and rain ratio (multiplicative) applied to the NASA POWER climatology (delta method); the same diagnosis + rotation engine runs on both | Point extraction via NASA NCCS THREDDS/NCSS (90 requests per cell, 5 sampled years per period and model); cached per cell and pre-computed for demo sites in `backend/app/data/projections/` (`scripts/warm_projections.py`). Model spread is shown. Soil wetness is scaled with the rain ratio, not projected. |
| Seasonal forecast (1–6 months) | **Not shipped** | ECMWF SEAS5 is reachable by point, but without its hindcast climatology the anomaly cannot be calibrated (at Mantaro SEAS5 gives ~300 mm in January vs 29–117 mm in NASA POWER). A calibrated version needs Copernicus C3S anomalies (free CDS API key). |

> **Disclaimer:** This prototype supports field exploration and **does not** replace farmer judgment or local agronomic review (seed availability, soil lab checks, planting dates).

---

## Map-First Digital Twin Flow

Every workspace belongs to an account (see [Authentication](#authentication)):
1. **Sign in or create an account:** email + password, or "Continue with Google" when configured. The session is an `HttpOnly` 7-day cookie with CSRF protection.
2. **Map-First Field Creation:** Draw your field boundary directly on the Leaflet satellite view or use high-accuracy OSS geolocation (`leaflet.locatecontrol`) to drop an editable `~1 ha` provisional plot.
3. **Minimal Parcel Form & `planting_date`:** Complete auto-generated name, seed/crop, planting date (`planting_date`, deriving `planting_month`), and irrigation regime (*Yes, continuous irrigation*, *Rainfed only*, *Occasional irrigation*), with optional soil/priority/livestock settings tucked below.
4. **3D Digital Twin (`React Three Fiber` + `drei`):** Explore your extruded polygon with real terrain relief, 2-layer NASA POWER soil wetness, instanced crops (representative plants over the whole parcel, enlarged on large parcels), seasonal lighting, and rain/frost/heat effects across all 12 months.

---

## Run with Docker (Recommended for Demo)

Builds the Vite + React + TypeScript frontend (`frontend/dist`) and serves it directly through FastAPI on port `8000`:

```sh
docker compose up -d --build field-shift
```

Open `http://127.0.0.1:8000` (or verify health at `http://127.0.0.1:8000/health`) and create an account; you land on the map with 0 parcels. **Watch demo** (`POST /v1/onboarding/demo`, signed-in only) adds a region's preset parcels to your account, e.g.:
- **Lote Mantaro — Papa** (`-12.0650, -75.2049`, Andean highlands, rainfed)
- **Valle Piura — Arroz** (`-5.1945, -80.6328`, coastal valley, irrigated)

To start from an empty database: `docker compose down -v && docker compose up -d --build field-shift`.

---

## Authentication

Spec: [`specs/002-auth`](specs/002-auth/spec.md). Everything user-facing is behind sign-in.

| Endpoint | Purpose |
|---|---|
| `GET /v1/auth/providers` | Which sign-in methods are enabled |
| `POST /v1/auth/register` | `{name, email, password}` → session cookie + CSRF |
| `POST /v1/auth/login` | `{email, password}`; 10 failed attempts / 15 min per email → 429 |
| `POST /v1/auth/logout` | Ends the session |
| `GET /v1/auth/google/start` → `/callback` | Google OpenID Connect (code + PKCE + state) |

Passwords are stored only as `scrypt` hashes. Google sign-in links to an existing account with the same verified email.

**Account & personal data** ([`specs/003`](specs/003-cuenta-datos-personales/spec.md), Peru Law 29733): forgot/reset password by email (`/v1/auth/password/forgot|reset`), one session per device, and "My account" to rename, change password, download all data (`GET /v1/account/export`) or delete the account (`DELETE /v1/account`). Sign-up requires accepting the privacy policy at `/privacidad`. Set `SMTP_*` to send email; without `SMTP_HOST` the reset link is printed in the server log (`docker compose logs field-shift`).

**Hardening** ([`specs/004`](specs/004-endurecimiento/spec.md)): non-root container, security headers, per-IP limits on the public NASA routes (`PUBLIC_RATE_LIMIT_PER_MIN`, default 30) and auth routes, and `Secure` cookies behind an HTTPS proxy (`FORWARDED_ALLOW_IPS`). Upgrading an existing server: run `docker compose run --rm --user root field-shift chown -R 10001:10001 /app/data` once.

**Enable Google:** in Google Cloud Console create an *OAuth client ID* (Web application) with the authorized redirect URI `http://127.0.0.1:8000/v1/auth/google/callback` (or `${PUBLIC_BASE_URL}/v1/auth/google/callback`), then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `PUBLIC_BASE_URL` in `.env`. Without them only email + password is shown.

The NASA contract endpoints used by Kusi Kusi (`/v1/parcel/diagnose`, `/v1/rotations/compare`, `/v1/scenarios/simulate`, `/v1/alerts/check`, `/v1/kusi/capability`) stay public: they return only public climate data.

---

## Run Locally (Development)

### 1. Build React Frontend
Note: `app/main.py` serves `frontend/dist/index.html`; run `npm run build` first (without it `/` answers 503 with that instruction).

```sh
cd frontend
npm ci
npm run build
```

### 2. Run FastAPI Backend & Tests

```sh
cd backend
uv sync --dev
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Run backend test suite:

```sh
cd backend
uv run pytest -q
```

Open `http://127.0.0.1:8000`. OpenAPI schema is available at `http://127.0.0.1:8000/openapi.json`.

---

## Kusi Kusi Onboarding Bridge

YACHA stores farmer profiles and parcels locally in `backend/.local-data/` (excluded from Git). Browser accounts use `/v1/auth/*` (see Authentication), while Kusi Kusi remains owner of verified WhatsApp/Telegram identity (`POST /v1/onboarding/start`, `/confirm`, `/claim` with `FIELD_SHIFT_KUSI_VERIFY_KEY`), and `/v1/onboarding/demo` seeds preset parcels into the signed-in account.

### Persistent local storage

YACHA uses SQLite for profiles, sessions, parcels, sowing data, polygons and registered-parcel analysis history. Default local file: `backend/.local-data/farmers.sqlite3`. Override with an absolute `FIELD_SHIFT_DB` path; Docker uses `/app/data/farmers.sqlite3` on the existing `field_shift_data` volume. Do not remove this volume to preserve data. SQLite runs in WAL mode with a 15-second busy timeout.

Successful `POST /v1/parcels/{id}/analyze` requests persist the complete response. On NASA HTTP 503, the backend can retrieve the latest matching snapshot from SQLite, returning `from_storage: true` and its original UTC `persisted_at`. Matching includes parcel attributes, scenario and language, and ownership is checked before lookup. Stored snapshots are historical evidence, not live weather. Analysis rows are removed with their parcel. Browser caching remains an optional accelerator; it is no longer the only copy of successful registered-parcel analyses. Previous browser-only snapshots are not automatically migrated.

### Prueba de humo del frontend

Con las dependencias existentes instaladas:

```bash
cd frontend
npm run typecheck
npm run build
```

`typecheck` ejecuta `tsc -b --noEmit` y detecta errores de tipos sin emitir JavaScript. El build también permite comprobar los tamaños de los chunks. Kusi y los paneles de diagnóstico se cargan bajo demanda con `React.lazy` y un skeleton de respaldo. Para una revisión manual: viewport de 375 px (botón **Ver demo**), zoom de una capa GIBS por encima y por debajo de su límite, créditos de textura Esri/EOX/fallback, y solicitud de análisis sin ubicación seleccionada.

Los créditos y licencias de fuentes y assets están en [ATTRIBUTIONS.md](ATTRIBUTIONS.md).
