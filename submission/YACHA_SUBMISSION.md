# YACHA — submission draft

Prepared from the current implementation and the submission fields supplied by the team. Nothing has been published or submitted. Copy only the content intended for each field. Items marked PENDING require the team's final information.

## Project Name

YACHA: Farming Decisions with NASA Data

The existing name “Project YACHA” can also be retained to match an already-created project page.

## Summary

YACHA helps farmers explore climate-resilient crop rotations using NASA data and their own priorities. Farmers map a field, enter crop and soil information, and choose whether to prioritize water, soil health, or supplemental income. The platform compares the current rotation with two alternatives, explaining the environmental evidence, potential benefits, and information requiring local review. NASA POWER provides historical climate context, while NASA NEX-GDDP-CMIP6 supports exploration of possible mid-century conditions around 2050. An interactive map, a 3D field view, and a conversational assistant make complex information easier to understand in Spanish and English. Sources, uncertainty, and limitations accompany the comparisons. YACHA addresses the challenge by connecting Earth observations with practical agricultural decisions while preserving farmer judgment. Our goal is to help farmers explore options that protect soil and manage water as conditions change: technology that adapts to the farmer, not the other way around.

## Project Demonstration

PENDING: insert the complete public URL of the recorded pitch/demo.

Before submitting, verify the actual exported duration is 30 seconds or less, the link opens without signing in, and any applicable SI disclosures are present. The recorded script is already approved by the team; no new recording is assumed.

## Project

PENDING: insert the complete public URL of the final application or project repository/showcase.

The project's public landing page should make the working demo, short usage instructions, data sources, limitations and source-code link easy to find. A localhost URL cannot serve as a public submission link.

## Project Details — copy-ready text

### Technology that adapts to the farmer

YACHA is a farmer-centered decision-support prototype for exploring crop rotations under changing climate and water conditions. Our starting question is: “Why should farmers adapt to technology? What if technology adapted to them?”

A farmer maps a field and provides its crop, irrigation, soil texture and priorities. YACHA brings that context together with environmental evidence and compares the current rotation with two alternatives. Farmers can explore priorities such as conserving water, caring for soil or considering forage-related supplemental income. Changing a priority changes the comparison through an explicit, rule-based scoring method.

### From NASA evidence to understandable choices

NASA POWER supplies historical temperature, rainfall, radiation and soil-wetness information. The platform derives seasonal risk indicators, reference evapotranspiration and climatic water balance. Historical daily data provide additional context on frost, heat and heavy rainfall. NASA GIBS supplies dated satellite imagery layers for visual exploration; these visualization layers are distinguished from numerical inputs to the analysis.

For exploration toward 2050, YACHA uses NASA NEX-GDDP-CMIP6 under SSP2-4.5. Monthly changes from three climate models are applied to the historical baseline, and the same rotation-comparison engine evaluates present and projected conditions. The implementation samples five years per period and model within 1995–2014 and 2041–2060 and shows the spread between models. These are possible climate conditions, not forecasts for a particular year or harvest.

### Farmer priorities and human judgment

Each rotation comparison provides an orientative index, contributing factors, potential benefits, information gaps and matters requiring local agricultural review. The index is not a probability of success. “Income” represents a qualitative forage-related priority, not a prediction of prices or farm profit.

The conversational assistant explains the available evidence in Spanish or English. Factual safeguards handle location, historical seasonal planning and missing information. A 3D field view illustrates terrain and seasonal conditions; its crop models are visual representations, not validated crop-growth or yield simulations. Saved observations are identified as saved data, and unavailable information is not silently replaced with synthetic climate observations.

### Creativity, implementation and intended impact

YACHA combines a map-first workflow, explainable rotation comparisons, exploration of mid-century climate conditions and accessible conversation in one system. Its design follows a human activity systems perspective: the farmer remains the decision-maker, and technology supports choices within that farmer's circumstances.

The prototype uses Python, FastAPI, Pydantic, HTTPX and SQLite on the backend, with TypeScript, React, Vite, Leaflet, Three.js and React Three Fiber on the frontend. Docker supports reproducible local deployment. NASA data are complemented by terrain, weather and agricultural reference sources, listed below.

Our intended impact is to make environmental information more usable for farmers exploring resilient rotations. We have exercised demo cases in Peru and the United States. Benefits such as reduced water consumption, improved soil health or additional income are objectives requiring field validation, not measured outcomes of this prototype.

### Current limits

Regional environmental datasets do not measure every condition inside a field. Crop-specific varieties, soil laboratory measurements, local markets, pests and management practices still require local review. Reference evapotranspiration is not a crop-stage-specific irrigation prescription. Mid-century soil wetness is adjusted with rainfall rather than independently projected. If shown, the field-sensor panel is a simulated integration demonstration, not a deployed sensor network. The tool supports agricultural expertise and farmer judgment.

## Use of Super Intelligence (SI)

### Confirmed use to declare

Select the form options corresponding to AI-assisted code and AI-assisted text where those outputs are included. The exact option labels were not supplied, so this draft does not invent them.

Copy-ready disclosure, adapted to the outputs actually included in the submission:

> We used AI coding assistance through OpenAI Codex for parts of implementation, debugging, testing and documentation, and used a large language model for the application's conversational explanations. AI assistance also contributed to submission text where adopted by the team. Environmental observations and climate-projection data come from the cited sources; they were not generated by the language model. Rotation scores and seasonal indicators are calculated by documented rules. Model-generated conversational text can be imperfect and is subject to evidence constraints and review.

### Media origin — confirm before selecting options

- Recorded pitch: PENDING confirmation of whether narration, visuals or editing used SI tools. A team member's own recording is not automatically SI-generated because code in the project used AI.
- In-app spoken messages: browser-synthesized speech, if included in the demonstration. Identify it as synthesized demo speech rather than a real farmer's recording.
- Local crop models: third-party Quaternius assets, not evidence of SI image generation by this team.
- Any SI-generated images/video actually included must carry the visible indicator required by the supplied form. Any SI-generated audio must be acknowledged in descriptive text and metadata. AI-assisted code/text disclosures must also be present in the public project, as applicable; the private form checkbox alone is insufficient.
- Do not describe NASA observations as SI-generated. Identify any separate synthetic sensor/test fixtures as simulated, and keep them separate from observations.

## NASA Data — resource name / Link URL

The following are used by the implementation. The descriptions distinguish numerical analysis from visualization.

| Link Text | Link URL |
|---|---|
| NASA POWER — historical climate, meteorological and soil-wetness data | https://power.larc.nasa.gov/docs/ |
| NASA NEX-GDDP-CMIP6 — mid-century climate projections | https://www.nccs.nasa.gov/data-collections/nex-gddp-cmip6/ |
| NASA NCCS THREDDS — NEX-GDDP-CMIP6 data access | https://ds.nccs.nasa.gov/thredds/catalog/AMES/NEX/GDDP-CMIP6/catalog.html |
| NASA GIBS — dated GPM IMERG, SMAP and MODIS visualization layers | https://nasa-gibs.github.io/gibs-api-docs/ |

NASA documentation links for POWER, NEX-GDDP-CMIP6 and GIBS were opened during preparation. Product citations, versions and any additional acknowledgments should remain in the public project's source documentation.

## Space Agency Partner & Other Data — resource name / Link URL

This inventory comes from the implementation, dependency manifests and ATTRIBUTIONS.md. It includes analytical inputs, visual-only sources, third-party assets and principal software. It does not claim that every external service or license has been independently rechecked in this drafting pass. Remove an optional resource only if it is absent from the final deliverable.

### Environmental and agricultural resources

| Link Text | Link URL |
|---|---|
| Copernicus DEM GLO-90 / Open-Meteo elevation service — terrain analysis | https://open-meteo.com/en/docs/elevation-api |
| ECMWF IFS forecasts via Open-Meteo — short-term weather context | https://open-meteo.com/en/docs/ecmwf-api |
| Copernicus Sentinel-2 L2A via Microsoft Planetary Computer — dated vegetation observations | https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a |
| FAO-56 — reference evapotranspiration methodology | https://www.fao.org/4/x0490e/x0490e00.htm |
| FAO Crop Water Needs — crop-cycle reference ranges | https://www.fao.org/4/s2022e/s2022e07.htm |
| INIA — Salcedo INIA quinoa variety reference, regional scope only | https://inia.gob.pe/wp-content/uploads/investigacion/programa/sistProductivo/variedad/quinua/Quinua-Salcedo.pdf |
| Natural Earth — approximate country boundaries | https://www.naturalearthdata.com/ |

### Imagery and visual assets

| Link Text | Link URL |
|---|---|
| Esri World Imagery — visual basemap and field texture | https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer |
| EOX Sentinel-2 cloudless — fallback imagery | https://s2maps.eu/ |
| OpenStreetMap contributors — map data | https://www.openstreetmap.org/copyright |
| OpenTopoMap — optional topographic basemap | https://opentopomap.org/about |
| AWS Terrain Tiles / Tilezen — 3D terrain tiles and mixed-source credits | https://registry.opendata.aws/terrain-tiles/ |
| Tilezen terrain-source acknowledgments | https://github.com/tilezen/joerd/blob/master/docs/attribution.md |
| Quaternius Ultimate Crops Pack — CC0 crop models | https://quaternius.com/packs/ultimatecrops.html |
| Quaternius GLB conversion provenance | https://github.com/trebeljahr/quaternius-showcase |
| pmndrs/drei-assets — cloud texture, if retained | https://github.com/pmndrs/drei-assets |

### Software and development tools

| Link Text | Link URL |
|---|---|
| Python | https://www.python.org/ |
| FastAPI | https://fastapi.tiangolo.com/ |
| Pydantic | https://docs.pydantic.dev/ |
| HTTPX | https://www.python-httpx.org/ |
| SQLite | https://www.sqlite.org/ |
| TypeScript | https://www.typescriptlang.org/ |
| React | https://react.dev/ |
| Vite | https://vite.dev/ |
| Leaflet | https://leafletjs.com/ |
| Three.js | https://threejs.org/ |
| React Three Fiber and Drei | https://github.com/pmndrs/react-three-fiber |
| Tailwind CSS | https://tailwindcss.com/ |
| Radix UI | https://www.radix-ui.com/ |
| Lucide icons | https://lucide.dev/ |
| Motion | https://motion.dev/ |
| Number Flow | https://number-flow.barvian.me/ |
| Geist font | https://vercel.com/font |
| Docker | https://www.docker.com/ |
| pytest | https://docs.pytest.org/ |
| OpenAI Codex — AI-assisted development and documentation | https://openai.com/codex/ |
| Groq — configured conversational model provider | https://console.groq.com/docs/ |

Include a link to the final public repository's package.json, Python dependency manifest and ATTRIBUTIONS.md for the complete versioned dependency and asset inventory. PENDING: those public repository URLs are not supplied here.

## Internal completion notes — not Project Details text

1. The demo and final project URLs are still missing from this draft. Their public accessibility has not been verified.
2. Confirm actual video duration using the exported file, not an estimate from the script.
3. Confirm the origin of pitch audio/visuals and apply the supplied SI indicators where applicable.
4. ATTRIBUTIONS.md still marks some asset rights as unverified, including the cloud texture and EOX imagery terms. Citing a resource is not proof of redistribution permission. Confirm rights or omit the affected asset from the delivered project.
5. This draft does not certify agronomic field validation, measured income/water benefits, complete offline operation, or a global crop suitability catalogue.
6. No public upload, publication, form submission or repository push has been performed.
