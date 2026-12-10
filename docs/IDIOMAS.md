# Idiomas de YACHA

Implementado localmente: español, inglés, portugués, francés, hindi y suajili. Quechua sureño (Cusco-Collao) se ofrece como borrador experimental de interfaz; requiere revisión de hablantes de esa variante.

## Alcance

| Idioma | Interfaz y datos presentados | Chat libre | Entrada por voz |
|---|---|---|---|
| Español | Sí | Sí | Sí |
| English | Sí | Sí | Sí |
| Português | Traducción automática, revisión local pendiente | Sí | Transcripción revisable |
| Français | Traducción automática, revisión local pendiente | Sí | Transcripción revisable |
| हिन्दी | Traducción automática, revisión local pendiente | Sí | Transcripción revisable |
| Kiswahili | Traducción automática, revisión local pendiente | Sí | Transcripción revisable |
| Runa Simi / Cusco-Collao | Borrador automático experimental | Bloqueado hasta revisión lingüística | No disponible |

La prueba del modelo en quechua produjo repeticiones y una explicación incoherente. Por eso el chat libre no se publica como funcional: informa del límite y permite continuar en español. El saludo es un mensaje fijo. Los textos automáticos de la interfaz tampoco constituyen una traducción agrícola validada. Las fechas del calendario quechua usan meses numéricos; otros formatos de fecha siguen es-PE mientras se valida una convención local.

## Implementación

- `backend/app/data/locales/languages.json`: idiomas, nombres nativos, formatos regionales y capacidades.
- `backend/app/data/locales/*.json`: catálogos locales con procedencia y estado de revisión. Se prepararon con traducción automática de textos estáticos; no se enviaron datos de agricultores o parcelas al traductor.
- `frontend/src/localization.ts`: carga diferida del catálogo elegido, plantillas con parámetros y conservación de identificadores/números. Inglés sigue siendo el idioma inicial; solo se recuerda una elección explícita.
- `backend/app/languages.py`: presentación de las mismas cantidades, estados y fuentes en los idiomas nuevos.
- El idioma no cambia país, coordenadas, zona agrícola, puntajes ni variables climáticas. Los nombres de parcelas del usuario se conservan.
- Los roles alimento/forraje/cobertura se determinan antes de traducir. No se infieren por el nombre de la planta traducido.
- El reconocimiento de voz recibe el código de idioma. Las transcripciones en los cuatro idiomas nuevos pasan al editor antes de consultar al asistente. Cambiar idioma o parcela cancela grabaciones y respuestas pendientes.
- El cambio de idioma no consulta un traductor externo en ejecución. Los mensajes técnicos no catalogados conservan inglés como respaldo. La conversación abierta usa el proveedor de IA ya configurado.

## Procedencia y límites

El primer borrador de catálogos se generó con el servicio público de Google Translate y se completó con el modelo configurado en YACHA. El servicio de Google no es una dependencia de producción ni se presupone una API oficial estable. `scripts/build_locale_catalogs.py` y `scripts/build_model_locale_catalogs.py` documentan la preparación; conservan traducciones previas y comprueban los marcadores de parámetros. No incluyen credenciales. Los nombres de meses se fijan desde Intl para evitar traducir “May” como verbo.

Fuentes de referencia:

- https://docs.cloud.google.com/translate/docs/languages
- https://github.com/openai/whisper/blob/main/whisper/tokenizer.py

La lista de idiomas de Whisper incluye portugués, francés, hindi y suajili, y no incluye quechua. El soporte técnico no garantiza reconocimiento correcto de cualquier acento. Las cuatro pruebas de audio usaron voces sintéticas de eSpeak NG, no grabaciones reales de agricultores. La revisión manual del texto transcrito sigue siendo importante.

## Evidencia

- `artifacts/multilingual/catalog-validation.json`: cobertura de los textos extraídos y marcadores de datos.
- `artifacts/multilingual/chat-results-before-quechua-guard.json`: prueba real de respuestas; incluye el resultado incoherente que motivó bloquear el chat libre quechua.
- `artifacts/multilingual/speech-results.json`: transcripciones de cuatro voces sintéticas; hay errores de palabras, no se presentan como reconocimiento perfecto.
- `backend/tests/test_multilingual.py`: parámetros, datos, idiomas API, calendario, nombres de parcelas y límites quechua.
- `frontend/scripts/verify-locales.mjs`: renderizado estático, selector, traducciones, parámetros y respaldo de datos. No es revisión visual en navegador.

Reproducir:

```sh
backend/.venv/bin/python -m pytest backend/tests/test_multilingual.py -q
cd frontend
node scripts/verify-locales.mjs
npm run build
```

Pendiente: revisión por hablantes, especialmente Cusco-Collao; recorrido visual en escritorio y móvil; pruebas con grabaciones naturales de hablantes. La sesión de implementación no tenía un navegador disponible.
