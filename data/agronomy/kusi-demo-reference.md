# Kusi global demo reference

Kusi uses field coordinates, elevation, irrigation, monthly climate and forecast evidence in Spanish or English. Language does not select a country or growing season.

`backend/app/crop_reference.py` supplies illustrative food-crop examples using developer-defined monthly temperature bands: cool (5–20 °C: potato, wheat, barley) and warm (20–35 °C: maize, sorghum, millet), excluding months flagged for frost. These bands are demo heuristics, not validated suitability thresholds. Monthly averages cannot establish planting dates, enough consecutive growing days, local production, yield or variety suitability. Unknown seasonal data returns no options. Altitude and water remain model context, not validated filters in this shortlist.

FAO reference, consulted 2026-11-15: https://www.fao.org/4/s2022e/s2022e07.htm (general crop water requirements and growth periods). The reference does not validate our temperature thresholds. NASA provides environmental evidence, not this crop catalogue. Local inventories and extension-service recommendations are not connected.

Farmer responses explain actions and purposes in everyday language; expert mode retains technical figures. If the model is unavailable, the UI explicitly provides a summary of loaded data and does not invent a local crop list.

## Country and next-year planning

Country lookup uses bundled Natural Earth admin-0 1:110m polygon boundaries, downloaded 2026-11-15 from https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson. `backend/app/data/countries.json` retains names, codes and polygons. Lookup is offline: coordinates are not sent to a geocoder. Boundaries are generalized: small islands, coastlines, borders and disputed territories need a more precise reference. A point outside the polygons remains unresolved. This is not a legal boundary reference and does not provide region, district or locality.

Monthly historical evidence and its risk flags now reach the chat. These describe typical patterns rather than a forecast for next year. Heat flags must not be interpreted as extreme heat every day. Immediate soil-moisture checks are reserved for immediate planting decisions, not the opening answer to annual planning questions.

## Conversation rehearsal and safeguards

`backend/app/seasonal_planning.py` now renders annual/seasonal planning directly from the supplied monthly evidence and illustrative food shortlist. It compresses consecutive months and translates month names independently of the UI language. It does not turn monthly frost indicators into a last-frost date, confirmed planting window or yield promise. An empty shortlist does not mean cultivation is impossible.

The chat sends a smaller context and omits rotation strategies unless the question concerns rotation, cover or fertilizer. No-climate crop/weather questions return an explicit insufficient-evidence response before reaching the model. A transient HTTP 429 receives at most one retry, honoring numeric Retry-After values up to 15 seconds; longer limits return unavailable. Technical provider bodies are not logged. Explanations, follow-up questions and other open-ended conversations still use the configured model and need ongoing evaluation.

The UI shows the selected field and its approximate country, a historical risk-month disclosure and saved-data status. Pending text and voice responses are invalidated on field, language, scenario or analysis changes. Archived forecasts are excluded from model context; a saved climatology remains historical evidence. If the provider is unavailable, the frontend can still greet, clarify, name loaded country metadata and summarize historical risk months without inventing a crop inventory.

Reproduce the offline frontend and race checks:

```sh
cd frontend
node scripts/verify-kusi-demo.mjs
```

Reproduce the HTTP/model rehearsal in a configured backend environment (use public demo coordinates only):

```sh
backend/.venv/bin/python scripts/simulate_kusi_demo.py \
  --snapshots frontend/src/data/verifiedSnapshots.json \
  --output /tmp/kusi-rehearsal --interval 6
```

The script sets FIELD_SHIFT_DB only inside its own process to a temporary database, creates a disposable demo account, exercises the real FastAPI routes, and writes replies/statuses without credentials or session tokens. It uses archived Peru captures and attempts fresh Kansas environmental evidence. It explicitly labels a synthetic climate fixture if that request fails. This is not a browser test and does not validate agronomic outcomes.
