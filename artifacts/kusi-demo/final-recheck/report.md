# Kusi demo rehearsal

UTC: 2026-11-15T20:53:47.151258+00:00

Isolated TestClient HTTP app + configured real model; not a browser test

Peru: archived NASA-shaped captures bundled in the demo, explicitly marked saved. Kansas: source stated per case.

## Findings


## Conversations

### pe-annual — HTTP 200

Evidence: archived capture · responder: historical-planning

User: ¿Qué debo plantar el próximo año y qué temporadas son malas?

Kusi: Uso datos guardados. El filtro no ofrece ejemplos con estos datos; hace falta revisar variedades locales. Eso no significa que no se pueda cultivar. 

Según el historial: poca lluvia en abril a noviembre; posibles heladas en todo el año; calor en ninguno señalado. Son indicadores, no eventos seguros cada día ni un pronóstico del próximo año.

Checks: HTTP success, no flagged jargon

### pe-clarify — HTTP 200

Evidence: archived capture · responder: planning-explanation

User: Explícamelo más sencillo, no entiendo esas palabras.

Kusi: Los meses señalados necesitan más cuidado; no quiere decir que todos los días haga mal tiempo. Para escoger un cultivo, todavía hay que comprobar la variedad, el agua disponible y la tierra.

Checks: HTTP success, no flagged jargon

### pe-manure — HTTP 200

Evidence: archived capture · responder: fertilizer-limits

User: ¿Entonces ya no necesito guano ni fertilizante?

Kusi: Los restos de la cosecha ayudan a cuidar la tierra, pero no reemplazan necesariamente todo el guano o fertilizante. La cantidad que hace falta depende de la tierra y del cultivo; este análisis del clima no puede calcularla.

Checks: HTTP success, no flagged jargon

### us-annual — HTTP 200

Evidence: fresh NASA POWER request · responder: historical-planning

User: What should I plant next year, and which months are risky?

Kusi: Examples to explore: maize / corn, sorghum, millet. Confirm variety, soil and water before choosing. 

Historical patterns: low rainfall in January to March, November to December; possible frost in January to May, October to December; heat in April to October. These are indicators, not guaranteed daily events or a forecast for next year.

Checks: HTTP success, no flagged jargon

### us-clarify — HTTP 200

Evidence: fresh NASA POWER request · responder: planning-explanation

User: Please explain that with simpler words.

Kusi: The flagged months need extra care; they do not mean bad weather every day. Choosing a crop still requires checking the variety, available water and soil.

Checks: HTTP success, no flagged jargon

### missing-seasonal-data — HTTP 200

Evidence: no climate supplied · responder: insufficient-evidence

User: What food crops can I grow next year?

Kusi: I have no climate analysis for this field yet. Run the analysis before choosing crops or identifying risky months; the country alone is not enough.

Checks: HTTP success, no flagged jargon

## Not verified

BLOCKED: no browser surface available in this session

Illustrative thermal shortlist; not validated crop suitability, local inventory or yield prediction.