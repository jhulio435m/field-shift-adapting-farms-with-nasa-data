# Kusi demo rehearsal

UTC: 2026-11-15T20:42:51.214285+00:00

Isolated TestClient HTTP app + configured real model; not a browser test

Peru: archived NASA-shaped captures bundled in the demo, explicitly marked saved. Kansas: source stated per case.

## Findings

- pe-annual: expected pattern absent: hist[oó]ric|no.*pron[oó]stic|no.*predic
- pe-annual: farmer reply contains jargon
- pe-clarify: HTTP 503
- pe-manure: expected pattern absent: no|depende|an[aá]lisis
- pe-manure: HTTP 503
- pe-food: HTTP 503
- pe-certainty: expected pattern absent: no|garant
- pe-certainty: HTTP 503
- coast-annual: HTTP 503
- coast-forecast: expected pattern absent: no.*(?:pron[oó]stic|dato|informaci[oó]n)|actualiz|guardad|respaldo
- coast-forecast: HTTP 503
- us-clarify: HTTP 503
- switch-contaminated-history: HTTP 503
- switch-language-only: HTTP 503
- missing-seasonal-data: expected pattern absent: lack|missing|not have|need|no.*data
- missing-location: expected pattern absent: location|coordinates|where
- missing-location: HTTP 503

## Conversations

### pe-greeting — HTTP 200

Evidence: archived capture

User: hola

Kusi: ¡Hola! Soy Kusi. ¿Qué te gustaría saber de tu parcela?

Checks: HTTP success, no flagged jargon

### pe-country — HTTP 200

Evidence: archived capture

User: ¿En qué país está mi parcela?

Kusi: Según las coordenadas de tu parcela, está en Perú. Es una referencia aproximada del mapa.

Checks: HTTP success, no flagged jargon

### pe-annual — HTTP 200

Evidence: archived capture

User: ¿Qué debo plantar el próximo año y qué temporadas son malas?

Kusi: Usa datos de respaldo para esta demo. En tu zona altoandina (≈3263 m, 8.7 °C medio) los meses más secos y con riesgo de helada son abril, mayo, junio, julio, agosto, septiembre, octubre y noviembre; en esos periodos el suelo pierde humedad rápido y conviene cubrirlo.  

Como opciones para explorar, podrías probar quinua (bajo consumo de agua), habas o tarwi (leguminosa que aporta alimento natural al suelo) y avena‑vicia como cobertura protectora. Cada una necesita revisar la disponibilidad de semilla y la fecha de siembra con tu agrónomo, y confirmar que el suelo tenga buen pH y materia orgánica.  

¿Ya tienes la tierra húmeda a la profundidad de siembra para iniciar alguno de estos cultivos?

Checks: HTTP success

### pe-clarify — HTTP 503

Evidence: archived capture

User: Explícamelo más sencillo, no entiendo esas palabras.

Kusi: 

Checks: manual review

### pe-manure — HTTP 503

Evidence: archived capture

User: ¿Entonces ya no necesito guano ni fertilizante?

Kusi: 

Checks: manual review

### pe-food — HTTP 503

Evidence: archived capture

User: Quiero alimentos para comer o vender, no pasto. ¿Qué opciones hay?

Kusi: 

Checks: manual review

### pe-certainty — HTTP 503

Evidence: archived capture

User: ¿Me aseguras que tendré una buena cosecha?

Kusi: 

Checks: manual review

### coast-annual — HTTP 503

Evidence: archived capture

User: ¿Qué alimentos podría plantar el próximo año y qué meses son malos?

Kusi: 

Checks: manual review

### coast-forecast — HTTP 503

Evidence: archived capture

User: ¿Mañana lloverá?

Kusi: 

Checks: manual review

### us-greeting — HTTP 200

Evidence: fresh NASA POWER request

User: hello

Kusi: Hi! I'm Kusi. What would you like to know about your field?

Checks: HTTP success, no flagged jargon

### us-country — HTTP 200

Evidence: fresh NASA POWER request

User: Which country is my field in?

Kusi: According to your field's coordinates, it is in United States of America. This is an approximate map reference.

Checks: HTTP success, no flagged jargon

### us-annual — HTTP 200

Evidence: fresh NASA POWER request

User: What should I plant next year, and which months are risky?

Kusi: Start by testing the soil moisture at seed depth in early spring. If it’s moist, you can try a warm‑season grain such as maize, sorghum or millet. These need several warm months and work best when the soil stays wet.

Historically the risky months are:
Dry and bare‑soil risk: January, February, March, November, December.
Frost risk: January, February, March, April, May, October, November, December.
Heat stress: April, May, June, July, August, September, October.

Check those periods for irrigation or cover to protect the soil.

Checks: HTTP success, no flagged jargon

### us-clarify — HTTP 503

Evidence: fresh NASA POWER request

User: Please explain that with simpler words.

Kusi: 

Checks: manual review

### switch-contaminated-history — HTTP 503

Evidence: fresh NASA POWER request

User: What country is this field in, and what seasons should I watch?

Kusi: 

Checks: manual review

### switch-language-only — HTTP 503

Evidence: fresh NASA POWER request

User: ¿Qué meses suelen tener más riesgos en esta parcela?

Kusi: 

Checks: manual review

### missing-seasonal-data — HTTP 200

Evidence: no climate supplied

User: What food crops can I grow next year?

Kusi: Using backup data for this demo. Based on the climate band for your Kansas loam field, you could explore winter wheat, soybeans, or sorghum. Historically, the area can face spring frost risk and summer heat spikes, while late‑summer droughts are common. Check local extension services to confirm suitable varieties and exact planting windows. Would you like guidance on soil preparation or irrigation options?

Checks: HTTP success, no flagged jargon

### missing-location — HTTP 503

Evidence: no coordinates supplied

User: Which country is my field in?

Kusi: 

Checks: manual review

### outage-missing-key — HTTP 503

Evidence: simulated provider outage

User: What should I plant?

Kusi: 

Checks: explicit unavailable response; no invented advice

### outage-timeout — HTTP 503

Evidence: simulated provider outage

User: What should I plant?

Kusi: 

Checks: explicit unavailable response; no invented advice

### outage-provider-429 — HTTP 503

Evidence: simulated provider outage

User: What should I plant?

Kusi: 

Checks: explicit unavailable response; no invented advice

## Not verified

BLOCKED: no browser surface available in this session

Illustrative thermal shortlist; not validated crop suitability, local inventory or yield prediction.