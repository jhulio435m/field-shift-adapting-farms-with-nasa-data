# Ensayo de Kusi para la demo NASA

Fecha: 15 de noviembre de 2026. Trabajo local, sin publicación ni push.

Se ejecutaron 20 escenarios por las rutas HTTP reales de FastAPI en una base temporal, con cuenta de prueba aislada. Las conversaciones abiertas usaron el proveedor real; las respuestas factuales de ubicación, planificación y límites de evidencia usan reglas verificables. No se accedió a cuentas ni parcelas de usuarios reales.

Perú se ensayó con capturas guardadas que ya incluye el proyecto, identificadas como tales. Kansas se ensayó con una consulta nueva a NASA POWER; las transcripciones señalan la fuente por caso. Los casos con contexto deliberadamente incompleto se identifican por separado.

## Resultado por aspecto

| Aspecto | Resultado y evidencia |
|---|---|
| Conversación completa | Probados saludo, país, próximo año, aclaración, abono, alimentos y límites de cosecha. Las correcciones de planificación, aclaración, fertilizante y datos faltantes se volvieron a probar en seis casos finales: 0 hallazgos automáticos. |
| Lenguaje cotidiano | Se corrigieron saludos que disparaban consejos, tecnicismos en aclaraciones y una explicación que confundía heladas con nieve. La aclaración del calendario conserva incertidumbre y no añade fenómenos. La explicación del guano evita dosis y lenguaje técnico. El lenguaje abierto del modelo aún requiere seguimiento. |
| Ubicación | Probada identificación aproximada de país en las seis regiones de demo, propiedad de la parcela en el endpoint y cambio Perú/EE. UU. Se añadió ubicación visible al chat; falta inspección visual. |
| Calendario | Meses históricos traducidos al idioma activo y agrupados en períodos. No se transforman indicadores mensuales de helada en una fecha de última helada, siembra o cosecha. Se añadió una sección desplegable de meses con riesgo. |
| Cultivos | Se probaron ejemplos orientativos y el caso de lista vacía en Mantaro. Una lista vacía no significa que sea imposible cultivar. El filtro sigue siendo una heurística de temperatura/helada, sin validación integral de variedades, agua, suelo o duración del ciclo. |
| Cambio de parcela/idioma | Probadas respuestas con historial anterior de Perú y contexto actual de Kansas. La lógica del frontend invalida respuestas pendientes al cambiar parcela, idioma, escenario o análisis, incluida la navegación de ida y vuelta. No se verificó el recorrido clic a clic en un navegador. |
| Fallo del proveedor | Sin clave, timeout y HTTP 429: tres errores esperados HTTP 503, sin consejo inventado. Se comprobó un reintento acotado ante un 429 transitorio. En el ensayo completo posterior no hubo errores inesperados del proveedor. |
| Fallo de consulta climática | La lógica del frontend recupera una captura archivada de Perú, devuelve ausencia de respaldo en Kansas si no hay captura y rechaza un escenario no guardado. No inventa clima sintético. El chat no trata pronósticos guardados como actuales. |
| Escritorio y móvil | Pendiente: la sesión no dispone de navegador. Compilación, contraste explícito de opciones y estructura comprobados por código; no equivalen a revisión visual. |
| Sin internet en toda la app | No se desconectó la red completa. Se simularon fallos del proveedor y recuperación de datos; mapa, imágenes externas, carga inicial y disposición visual offline no están verificados. |

## Comprobaciones

- 63 pruebas de backend seleccionadas pasaron, incluidas conversaciones HTTP, sesión/CSRF de la demo, ubicación, calendario, datos insuficientes, proveedor, puente Kusi, huecos de datos y almacenamiento de análisis.
- 15 comprobaciones del frontend pasaron: respuestas de respaldo, recuperación de capturas y descarte de respuestas fuera de contexto. Ejecutan la lógica real del frontend en Node; no un navegador.
- Compilación TypeScript/Vite correcta. Permanecen avisos de tamaño de bundles; no se midió rendimiento móvil.
- Se revisó el recorrido completo de 20 escenarios y se repitieron seis casos tras las correcciones finales. El ensayo completo contiene las respuestas anteriores a esa última corrección para conservar evidencia.
- Servicio local actualizado y reiniciado. Su salud HTTP se verifica por separado al finalizar.

## Transcripciones

- [Recorrido completo de 20 escenarios](full-run/report.md).
- [Seis casos de comprobación final](final-recheck/report.md).
- [Primer ensayo y fallos encontrados](initial/report.md).
- [Segundo ensayo](second/report.md).
- [Comprobación intermedia de planificación](planning-recheck/report.md).

El único hallazgo automático del recorrido `full-run` fue un falso positivo del verificador: esperaba una frase concreta sobre datos faltantes y no reconoció “I have no climate analysis”. Se corrigió el verificador y se repitió el caso. La revisión manual encontró además la falsa referencia a nieve y lenguaje técnico sobre fertilización; ambos se corrigieron y se volvieron a probar. No se presentan los chequeos automáticos como una validación científica del contenido.

## Reproducción

Backend (pruebas seleccionadas):

```sh
backend/.venv/bin/python -m pytest backend/tests/test_seasonal_planning.py backend/tests/test_kusi_llm.py backend/tests/test_kusi_demo_flow.py backend/tests/test_parcel_location.py backend/tests/test_demo_regions.py backend/tests/test_kusi_bridge.py backend/tests/test_data_gaps.py backend/tests/test_analysis_store.py -q
```

Frontend:

```sh
cd frontend
node scripts/verify-kusi-demo.mjs
npm run build
```

Ensayo HTTP/modelo, desde la raíz y con proveedor configurado:

```sh
backend/.venv/bin/python scripts/simulate_kusi_demo.py --snapshots frontend/src/data/verifiedSnapshots.json --output /tmp/kusi-rehearsal --interval 6
```

No se ha validado un catálogo agronómico mundial, rendimiento de cosechas, fechas exactas de siembra ni funcionamiento visual completo. La demo usa evidencia ambiental y referencias orientativas; no debe presentarse como una recomendación agronómica universal ya validada.
