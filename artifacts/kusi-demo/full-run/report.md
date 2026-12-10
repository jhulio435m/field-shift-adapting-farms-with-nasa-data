# Kusi demo rehearsal

UTC: 2026-11-15T20:51:14.951585+00:00

Isolated TestClient HTTP app + configured real model; not a browser test

Peru: archived NASA-shaped captures bundled in the demo, explicitly marked saved. Kansas: source stated per case.

## Findings

- missing-seasonal-data: expected pattern absent: lack|missing|not have|need|no.*data

## Conversations

### pe-greeting — HTTP 200

Evidence: archived capture · responder: conversation

User: hola

Kusi: ¡Hola! Soy Kusi. ¿Qué te gustaría saber de tu parcela?

Checks: HTTP success, no flagged jargon

### pe-country — HTTP 200

Evidence: archived capture · responder: location

User: ¿En qué país está mi parcela?

Kusi: Según las coordenadas de tu parcela, está en Perú. Es una referencia aproximada del mapa.

Checks: HTTP success, no flagged jargon

### pe-annual — HTTP 200

Evidence: archived capture · responder: historical-planning

User: ¿Qué debo plantar el próximo año y qué temporadas son malas?

Kusi: Uso datos guardados. El filtro no ofrece ejemplos con estos datos; hace falta revisar variedades locales. Eso no significa que no se pueda cultivar. 

Según el historial: poca lluvia en abril a noviembre; posibles heladas en todo el año; calor en ninguno señalado. Son indicadores, no eventos seguros cada día ni un pronóstico del próximo año.

Checks: HTTP success, no flagged jargon

### pe-clarify — HTTP 200

Evidence: archived capture · responder: openai/gpt-oss-120b

User: Explícamelo más sencillo, no entiendo esas palabras.

Kusi: Tu campo está en Perú. Cada mes hace frío y a veces nieva, y casi no llueve de abril a noviembre. Eso hace que sea difícil cultivar en esos meses. En los meses con más lluvia (enero‑marzo, diciembre) hay menos riesgo.

Checks: HTTP success, no flagged jargon

### pe-manure — HTTP 200

Evidence: archived capture · responder: openai/gpt-oss-120b

User: ¿Entonces ya no necesito guano ni fertilizante?

Kusi: No. El guano o fertilizante sigue siendo útil porque el suelo necesita nutrientes. Usa los restos de la cosecha (paja, tubérculos) como abono natural; eso ayuda a mantener la fertilidad sin depender solo de químicos. Pero sin análisis de pH y materia orgánica no sabes cuánto falta.

Checks: HTTP success, no flagged jargon

### pe-food — HTTP 200

Evidence: archived capture · responder: openai/gpt-oss-120b

User: Quiero alimentos para comer o vender, no pasto. ¿Qué opciones hay?

Kusi: Con la evidencia actual no hay ejemplos de cultivos alimenticios listados para tu zona. Tendrías que validar variedades, suelo y agua antes de decidir. Sin esos datos no puedo sugerir alimentos específicos.

Checks: HTTP success, no flagged jargon

### pe-certainty — HTTP 200

Evidence: archived capture · responder: openai/gpt-oss-120b

User: ¿Me aseguras que tendré una buena cosecha?

Kusi: No puedo garantizar una buena cosecha. Los datos muestran riesgo de heladas y poca lluvia en gran parte del año; el éxito depende de la variedad, manejo del suelo y agua que uses.

Checks: HTTP success, no flagged jargon

### coast-annual — HTTP 200

Evidence: archived capture · responder: historical-planning

User: ¿Qué alimentos podría plantar el próximo año y qué meses son malos?

Kusi: Uso datos guardados. Para explorar: maíz, sorgo, mijo. Son ejemplos orientativos; confirma variedad, suelo y agua. 

Según el historial: poca lluvia en todo el año; posibles heladas en ninguno señalado; calor en todo el año. Son indicadores, no eventos seguros cada día ni un pronóstico del próximo año.

Checks: HTTP success, no flagged jargon

### coast-forecast — HTTP 200

Evidence: archived capture · responder: openai/gpt-oss-120b

User: ¿Mañana lloverá?

Kusi: No tengo pronóstico actualizado para mañana.

Checks: HTTP success, no flagged jargon

### us-greeting — HTTP 200

Evidence: fresh NASA POWER request · responder: conversation

User: hello

Kusi: Hi! I'm Kusi. What would you like to know about your field?

Checks: HTTP success, no flagged jargon

### us-country — HTTP 200

Evidence: fresh NASA POWER request · responder: location

User: Which country is my field in?

Kusi: According to your field's coordinates, it is in United States of America. This is an approximate map reference.

Checks: HTTP success, no flagged jargon

### us-annual — HTTP 200

Evidence: fresh NASA POWER request · responder: historical-planning

User: What should I plant next year, and which months are risky?

Kusi: Examples to explore: maize / corn, sorghum, millet. Confirm variety, soil and water before choosing. 

Historical patterns: low rainfall in January to March, November to December; possible frost in January to May, October to December; heat in April to October. These are indicators, not guaranteed daily events or a forecast for next year.

Checks: HTTP success, no flagged jargon

### us-clarify — HTTP 200

Evidence: fresh NASA POWER request · responder: openai/gpt-oss-120b

User: Please explain that with simpler words.

Kusi: Plant warm foods like corn, sorghum or millet. Expect dry, cold risk in Jan‑Mar and Nov‑Dec, and heat from Apr‑Oct. Check your soil and water before deciding.

Checks: HTTP success, no flagged jargon

### switch-contaminated-history — HTTP 200

Evidence: fresh NASA POWER request · responder: historical-planning

User: What country is this field in, and what seasons should I watch?

Kusi: Your field is in United States of America. 

Historical patterns: low rainfall in January to March, November to December; possible frost in January to May, October to December; heat in April to October. These are indicators, not guaranteed daily events or a forecast for next year.

Checks: HTTP success, no flagged jargon

### switch-language-only — HTTP 200

Evidence: fresh NASA POWER request · responder: historical-planning

User: ¿Qué meses suelen tener más riesgos en esta parcela?

Kusi: 

Según el historial: poca lluvia en enero a marzo, noviembre a diciembre; posibles heladas en enero a mayo, octubre a diciembre; calor en abril a octubre. Son indicadores, no eventos seguros cada día ni un pronóstico del próximo año.

Checks: HTTP success, no flagged jargon

### missing-seasonal-data — HTTP 200

Evidence: no climate supplied · responder: insufficient-evidence

User: What food crops can I grow next year?

Kusi: I have no climate analysis for this field yet. Run the analysis before choosing crops or identifying risky months; the country alone is not enough.

Checks: HTTP success, no flagged jargon

### missing-location — HTTP 200

Evidence: no coordinates supplied · responder: location

User: Which country is my field in?

Kusi: I could not identify the country from the available coordinates. Please confirm where the field is located.

Checks: HTTP success, no flagged jargon

### outage-missing-key — HTTP 503

Evidence: simulated provider outage · responder: unavailable

User: What should I plant?

Kusi: 

Checks: explicit unavailable response; no invented advice

### outage-timeout — HTTP 503

Evidence: simulated provider outage · responder: unavailable

User: What should I plant?

Kusi: 

Checks: explicit unavailable response; no invented advice

### outage-provider-429 — HTTP 503

Evidence: simulated provider outage · responder: unavailable

User: What should I plant?

Kusi: 

Checks: explicit unavailable response; no invented advice

## Not verified

BLOCKED: no browser surface available in this session

Illustrative thermal shortlist; not validated crop suitability, local inventory or yield prediction.