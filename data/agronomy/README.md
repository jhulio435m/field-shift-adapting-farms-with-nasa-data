# Duraciones de cultivos para Field Shift

Catálogo de referencia descargado el 15-11-2026. Alcance mundial, sin país predeterminado. Los rangos globales son orientativos; los perfiles regionales se aplican únicamente si coinciden ubicación y variedad.

## Qué significa cada duración

FAO tabla 6: días desde siembra o trasplante hasta el último día de cosecha.
No representa necesariamente días hasta la primera cosecha, vida de la planta ni
fecha de muerte. Los valores dependen de variedad, clima, fecha de instalación y manejo.
La tabla 7 contiene etapas orientadas al cálculo de necesidades hídricas; no son
cuatro etapas botánicas ni cuatro modelos GLB equivalentes.

Se conserva el documento fuente HTML y un importador reproducible:
`python3 scripts/import_crop_lifecycles.py`.
El dato adicional de Salcedo INIA es un perfil regional de Perú, no un valor global de quinua. Fue verificado en el texto publicado en línea;
no se descargó su PDF por un error de certificado del servidor.

## Rangos disponibles

| Cultivo o grupo (nombre original) | Días de referencia | Precaución |
|---|---:|---|
| Alfalfa | 100–365 | Ciclo de producción/corte; no vida total |
| Millet | 105–140 | Validar variedad y zona |
| Banana | 300–365 | Ciclo de producción/corte; no vida total |
| Onion green | 70–95 | Validar variedad y zona |
| Barley/Oats/Wheat | 120–150 | Validar variedad y zona |
| Onion dry | 150–210 | Validar variedad y zona |
| Bean green | 75–90 | Validar variedad y zona |
| Peanut/Groundnut | 130–140 | Validar variedad y zona |
| Bean dry | 95–110 | Validar variedad y zona |
| Pea | 90–100 | Validar variedad y zona |
| Cabbage | 120–140 | Validar variedad y zona |
| Pepper | 120–210 | Validar variedad y zona |
| Carrot | 100–150 | Validar variedad y zona |
| Potato | 105–145 | Validar variedad y zona |
| Citrus | 240–365 | Ciclo de producción/corte; no vida total |
| Radish | 35–45 | Validar variedad y zona |
| Cotton | 180–195 | Validar variedad y zona |
| Rice | 90–150 | Validar variedad y zona |
| Cucumber | 105–130 | Validar variedad y zona |
| Sorghum | 120–130 | Validar variedad y zona |
| Eggplant | 130–140 | Validar variedad y zona |
| Soybean | 135–150 | Validar variedad y zona |
| Flax | 150–220 | Validar variedad y zona |
| Spinach | 60–100 | Validar variedad y zona |
| Grain/small | 150–165 | Validar variedad y zona |
| Squash | 95–120 | Validar variedad y zona |
| Lentil | 150–170 | Validar variedad y zona |
| Sugarbeet | 160–230 | Validar variedad y zona |
| Lettuce | 75–140 | Validar variedad y zona |
| Sugarcane | 270–365 | Ciclo de producción/corte; no vida total |
| Maize sweet | 80–110 | Validar variedad y zona |
| Sunflower | 125–130 | Validar variedad y zona |
| Maize grain | 125–180 | Validar variedad y zona |
| Tobacco | 130–160 | Validar variedad y zona |
| Melon | 120–160 | Validar variedad y zona |
| Tomato | 135–180 | Validar variedad y zona |
| Quinoa — Salcedo INIA | 150–150 | Validar variedad y zona |

## Cobertura de los 12 tipos actuales de la app

- Maíz: distinguir grano (125–180) de choclo/maíz dulce (80–110).
- Papa: referencia FAO 105–145, pendiente de especie/variedad y región de la parcela.
- Trigo/cereal: referencia agrupada cebada/avena/trigo 120–150.
- Arroz: 90–150; verificar si se cuenta desde siembra o trasplante en la variedad elegida.
- Quinua: 150 solo para el perfil regional Salcedo INIA (Perú); duración global no determinada en este catálogo.
- Hortalizas mixtas, leguminosas y raíces: requieren especie concreta; no hay una duración única.
- Tomate: 135–180 hasta última cosecha, no necesariamente primera recolección.
- Cucurbitáceas: zapallo 95–120; melón 120–160; no asumir que melón y sandía son equivalentes.
- Forraje: alfalfa 100–365 como referencia de producción, no muerte anual. Separar establecimiento y cortes.
- Frutales: cítricos 240–365 como período productivo, no vida del árbol. Manzano/tuna sin perfil local todavía.

## Estados que debe manejar el simulador

1. No sembrado: antes de la fecha registrada.
2. Establecimiento y desarrollo: duración específica de especie/variedad.
3. Ventana estimada de cosecha: rango con fuente, no confirmación de cosecha.
4. Cosechado: solo con evento registrado o escenario explícito de simulación.
5. Posmadurez/senescencia: depende de especie; no declarar pudrición por calendario.
6. Cortado/rebrote: para forrajes con eventos de corte.
7. Perenne: mantener planta entre ciclos; no eliminar al finalizar la campaña.

No se dispone aún de un modelo de pudrición/enfermedad ni datos de campo para
predecir mortalidad. Evitar que la animación de 120 días actual se interprete
como predicción: el visor ya consulta este catálogo para los tipos con especie identificable.

## Fuentes

- FAO, Crop Water Needs, tablas 6 y 7: https://www.fao.org/4/s2022e/s2022e07.htm
- INIA, Quinua Salcedo: https://inia.gob.pe/wp-content/uploads/investigacion/programa/sistProductivo/variedad/quinua/Quinua-Salcedo.pdf

## Separación de datos a escala mundial

- NASA POWER: condiciones ambientales en coordenadas de la parcela, con resolución y disponibilidad según variable.
- FAO: rangos agronómicos globales orientativos; no son mediciones NASA.
- Perfiles regionales: solo se seleccionan al coincidir especie/variedad y región, nunca por defecto mundial.
- La adaptación climática de la duración necesita un modelo validado por cultivo (p. ej., tiempo térmico, fotoperíodo y límites de estrés). No hay parámetros globales validados integrados aún.
- El reloj del visor muestra UTC explícitamente para todas las parcelas; no se presupone UTC−5.

## Integración actual

`frontend/src/lib/cropLifecycle.ts` selecciona referencias globales para maíz grano, papa, trigo/cereal, arroz y tomate. Los grupos amplios y quinua sin variedad permanecen sin duración definida; el perfil regional Salcedo INIA no se aplica automáticamente. La línea avanza en días reales desde la fecha registrada. Se usa el punto medio del rango para la escala visual, y perfiles de etapas FAO cuando existen; no es una predicción climática. La barra muestra el rango y permite revisar 30 días adicionales. Al superar el rango no registra cosecha, pudrición ni muerte.
