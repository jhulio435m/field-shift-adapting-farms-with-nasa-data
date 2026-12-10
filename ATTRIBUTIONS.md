# Créditos, fuentes y licencias

Revisión: 2026-11-15. Las licencias de las bibliotecas no se extienden automáticamente a datos, imágenes ni modelos. “Verificar” indica condiciones que no se pudieron confirmar para el material concreto.

## Datos e imágenes

| Fuente | Uso | Atribución y condiciones |
|---|---|---|
| NASA POWER | Clima, radiación y humedad por coordenadas | Crédito NASA POWER / NASA Langley Research Center. Datos de acceso abierto; **verificar** los términos y cita específica del producto/período empleado. [Documentación](https://power.larc.nasa.gov/docs/) y [FAQ](https://power.larc.nasa.gov/docs/faqs/). |
| NASA GIBS | Capas de visualización satelital del mapa | Reconocer las imágenes proporcionadas por NASA GIBS, parte de ESDIS. **Verificar** licencia, proveedor y cita de cada capa; GIBS es el servicio, no una licencia única para todos los productos. [Guía oficial de reconocimiento](https://nasa-gibs.github.io/gibs-api-docs/). |
| NASA SRTM / AWS Terrain Tiles, Mapzen/Tilezen | Elevación Terrarium del terreno 3D | AWS aloja una composición de fuentes, no exclusivamente SRTM. SRTM es de dominio público según Tilezen; otros aportantes tienen sus propias atribuciones. **Verificar** las fuentes de cada región y conservar los créditos correspondientes. [Registro AWS](https://registry.opendata.aws/terrain-tiles/) · [Detalle de atribuciones](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). |
| Esri World Imagery / Maxar y otros proveedores | Imagen base y textura de terreno | Mostrar `© Esri, Maxar` al utilizar esta fuente. Es un servicio sujeto a términos de Esri y sus proveedores, **no CC0**. **Verificar** los créditos adicionales por región, derechos de almacenamiento y redistribución. [Servicio y créditos](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) · [Términos Esri](https://www.esri.com/en-us/legal/terms/full-master-agreement). |
| Sentinel-2 cloudless, EOX | Textura alternativa `s2cloudless-2020_3857` | Mostrar `Sentinel‑2 cloudless © EOX`. **Verificar** la licencia y texto completo de atribución específicos de la edición 2020; el sitio de referencia no respondió durante esta revisión. No asumir que los términos de una edición diferente aplican a este mosaico. [Proyecto](https://s2maps.eu/) · [Servicio utilizado](https://tiles.maps.eox.at/). |
| Natural Earth | Identificación aproximada de país, sin geocodificación externa | Límites admin-0 1:110m, dominio público. No son límites legales ni identifican localidades. [Fuente](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_admin_0_countries.geojson) · [Condiciones](https://www.naturalearthdata.com/about/terms-of-use/). |
| OpenStreetMap | Mapa base | Datos © OpenStreetMap contributors, ODbL 1.0. Mantener enlace a licencia y atribución visible. El servicio de tiles tiene una política independiente. [Copyright](https://www.openstreetmap.org/copyright) · [Política de tiles](https://operations.osmfoundation.org/policies/tiles/). |
| OpenTopoMap | Base topográfica opcional | Datos OSM/SRTM y cartografía OpenTopoMap; **verificar** el crédito completo y condiciones del servicio antes de redistribuir tiles. [Sitio](https://opentopomap.org/about). |

## Assets locales

| Archivos | Autor / procedencia | Licencia y evidencia |
|---|---|---|
| `frontend/public/models/vegetation/*.glb` | Quaternius, Ultimate Crops Pack. Conversiones GLB obtenidas de `trebeljahr/quaternius-showcase`. | **CC0 1.0**, confirmado para este pack en la [página del autor](https://quaternius.com/packs/ultimatecrops.html). La licencia del código del showcase no sustituye la de los assets. [Inventario de licencias](https://github.com/trebeljahr/quaternius-showcase/blob/main/LICENSES.md). El directorio local contiene `LICENSE-CC0.txt`, `SOURCES.md` y `manifest.json` con revisión fijada y SHA-256 de cada GLB. La declaración se refiere al Ultimate Crops Pack descargado; **verificar** individualmente cualquier nuevo asset que se agregue. |
| `frontend/public/models/fauna/cloud.png` | `pmndrs/drei-assets`, textura empleada por Drei Cloud. | **Verificar**: no se confirmó una licencia explícita que cubra esta imagen. No asignarle MIT solo porque Drei use MIT. [Repositorio de assets](https://github.com/pmndrs/drei-assets) · [Imagen referenciada por Drei](https://github.com/pmndrs/drei-assets/blob/9225a9f1fbd449d9411125c2f419b843d0308c9f/cloud.png). |

## Referencias agronómicas

El catálogo de ciclos utiliza tablas FAO y un perfil regional INIA, documentados en `data/agronomy/README.md`. No son datos NASA ni predicciones fisiológicas. **Verificar** los términos de reproducción de sus documentos fuente antes de redistribuirlos fuera del proyecto.

## Traducciones

Los catálogos adicionales son borradores automáticos preparados con Google Translate (https://translate.google.com/) y el modelo de lenguaje configurado en YACHA. Se traducen textos estáticos, no datos personales. La revisión de hablantes está pendiente. El quechua requiere adaptación y validación de la variante Cusco-Collao; el chat libre está bloqueado. Ver `docs/IDIOMAS.md`.
