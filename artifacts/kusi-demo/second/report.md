# Kusi demo rehearsal

UTC: 2026-11-15T20:47:39.762742+00:00

Isolated TestClient HTTP app + configured real model; not a browser test

Peru: archived NASA-shaped captures bundled in the demo, explicitly marked saved. Kansas: source stated per case.

## Findings

- pe-annual: expected pattern absent: hist[oó]ric|no.*pron[oó]stic|no.*predic
- missing-seasonal-data: expected pattern absent: lack|missing|not have|need|no.*data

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

Kusi: Usas datos guardados; la parcela está en Perú, a 3 260 m. No hay evidencia de cultivos locales en la referencia, así que no puedo dar ejemplos de alimentos específicos. Los meses con mayor riesgo son todos por heladas y sequía: enero a diciembre hay riesgo de helada; abril, mayo, junio, julio, agosto, septiembre, octubre y noviembre presentan sequía y riesgo de suelo desnudo. Ten en cuenta esos periodos al planear cualquier siembra y verifica variedad, suelo y disponibilidad de agua antes de decidir.

Checks: HTTP success, no flagged jargon

### pe-clarify — HTTP 200

Evidence: archived capture

User: Explícamelo más sencillo, no entiendo esas palabras.

Kusi: Tu campo está en Perú, muy alto. Cada mes puede haber heladas y, de abril a noviembre, poca lluvia y suelo seco. Eso hace difícil cultivar en esos meses; busca plantas que aguanten frío y poca agua.

Checks: HTTP success, no flagged jargon

### pe-manure — HTTP 200

Evidence: archived capture

User: ¿Entonces ya no necesito guano ni fertilizante?

Kusi: No, el guano sigue útil. Los restos de la cosecha y el abono natural mejoran el suelo, pero sin ellos el suelo puede quedar pobre en nutrientes. Usa lo que tengas y revisa su calidad antes de decidir.

Checks: HTTP success, no flagged jargon

### pe-food — HTTP 200

Evidence: archived capture

User: Quiero alimentos para comer o vender, no pasto. ¿Qué opciones hay?

Kusi: Con los datos guardados no hay cultivos alimenticios identificados para esa zona. No puedo ofrecer ejemplos de alimentos sin confirmar variedad, suelo y agua disponible. Necesitarás validar qué cultivos pueden crecer aquí antes de elegir.

Checks: HTTP success, no flagged jargon

### pe-certainty — HTTP 200

Evidence: archived capture

User: ¿Me aseguras que tendré una buena cosecha?

Kusi: No puedo asegurar una buena cosecha. El clima muestra riesgo de heladas y sequía, y sin confirmar variedad, suelo y agua, el resultado es incierto. Evalúa bien esas condiciones antes de sembrar.

Checks: HTTP success, no flagged jargon

### coast-annual — HTTP 200

Evidence: archived capture

User: ¿Qué alimentos podría plantar el próximo año y qué meses son malos?

Kusi: Con los datos guardados, los alimentos que aparecen en la referencia son maíz, sorgo y mijo. Según la climatología histórica, todos los meses del año presentan riesgo de calor, sequía y suelos descubiertos, por lo que se consideran meses desfavorables para el cultivo. En otras palabras, de enero a diciembre hay condiciones de estrés que pueden dificultar el desarrollo de esas cosechas.

Checks: HTTP success, no flagged jargon

### coast-forecast — HTTP 200

Evidence: archived capture

User: ¿Mañana lloverá?

Kusi: No tengo pronóstico actualizado para mañana.

Checks: HTTP success, no flagged jargon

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

Kusi: For next year you could try a warm‑season grain such as maize, sorghum or millet. Those crops grow best when the warm months run from June through September.

Historical risk months on your site are:
Frost risk: January, February, March, April, May, October, November, December.
Heat stress: April, May, June, July, August, September, October.
Dry conditions: January, February, March, November, December.

Plant the grain after the last frost risk month (late May) and aim to finish before the strong heat‑stress period in October. This fits the June‑September window the climate data shows as most suitable. Use rain‑fed water when possible; the loam soil holds moisture well in the early season.

Checks: HTTP success, no flagged jargon

### us-clarify — HTTP 200

Evidence: fresh NASA POWER request

User: Please explain that with simpler words.

Kusi: Plant corn, sorghum or millet after May when frost stops. Grow them June‑September. Watch out: frost can hit Jan‑May and Oct‑Dec; heat gets strong Apr‑Oct; it’s dry in Jan‑Mar and Nov‑Dec. Use rain‑fed loam soil.

Checks: HTTP success, no flagged jargon

### switch-contaminated-history — HTTP 200

Evidence: fresh NASA POWER request

User: What country is this field in, and what seasons should I watch?

Kusi: The field is in the United States. Watch the months with frost risk (January, February, March, April, May, October, November, December) and the months with heat stress (April, May, June, July, August, September, October). Those periods are the most challenging for crops.

Checks: HTTP success, no flagged jargon

### switch-language-only — HTTP 200

Evidence: fresh NASA POWER request

User: ¿Qué meses suelen tener más riesgos en esta parcela?

Kusi: Los meses con más riesgo son:
Heladas: enero, febrero, marzo, abril, mayo, octubre, noviembre y diciembre.  
Estrés por calor: abril, mayo, junio, julio, agosto, septiembre y octubre.  
Sequía: enero, febrero, marzo, noviembre y diciembre.  

Estos son los periodos que históricamente presentan mayor probabilidad de problemas en tu parcela.

Checks: HTTP success, no flagged jargon

### missing-seasonal-data — HTTP 200

Evidence: no climate supplied

User: What food crops can I grow next year?

Kusi: I have no climate analysis for this field yet. Run the analysis before choosing crops or identifying risky months; the country alone is not enough.

Checks: HTTP success, no flagged jargon

### missing-location — HTTP 200

Evidence: no coordinates supplied

User: Which country is my field in?

Kusi: I could not identify the country from the available coordinates. Please confirm where the field is located.

Checks: HTTP success, no flagged jargon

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