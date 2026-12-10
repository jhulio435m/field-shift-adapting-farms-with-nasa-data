import { parcelMarkerIcon } from '../lib/parcelMarkerIcon';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateControl } from 'leaflet.locatecontrol';
import 'leaflet.locatecontrol/dist/L.Control.Locate.min.css';
import {
  Check,
  CloudRain,
  Droplets,
  Layers,
  Map as MapIcon,
  PenTool,
  RotateCcw,
  Snowflake,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import { tr } from '../i18n';
import {
  buildProvisionalSquarePolygon,
  computePolygonAreaHa,
  computePolygonCentroid,
  computePolygonPerimeterM,
  getEffectivePolygon,
} from '../lib/parcelGeometry';
import type { Language, Parcel, ParcelDiagnosis } from '../types';

import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

type BaseMapKey = 'osm' | 'satellite' | 'topo';
type NasaFilterKey = 'none' | 'precip' | 'soil' | 'lst' | 'ndvi' | 'water';
type GibsMosaicDate = '2026-07-01' | '2026-02-15' | '2025-07-01';

interface ParcelMapProps {
  lat: number | null;
  lon: number | null;
  language: Language;
  focusZoom?: number;
  cameraState?: MutableRefObject<{ center: [number, number]; zoom: number; consumedFocus: number }>;
  parcels?: Parcel[];
  focusedParcel?: Parcel | null;
  diagnosis?: ParcelDiagnosis | null;
  pendingPolygon?: [number, number][] | null;
  externalDrawTrigger?: number;
  externalLocateTrigger?: number;
  onSelectCoords: (lat: number, lon: number) => void;
  onSelectParcel?: (id: string) => void;
  onPolygonComplete?: (
    polygon: [number, number][],
    areaHa: number,
    centroidLat: number,
    centroidLon: number,
    isEstimated: boolean,
  ) => void;
}

interface FilterOptionConfig {
  key: NasaFilterKey;
  label: string;
  shortLabel: string;
  icon: typeof MapIcon;
  color: string;
  hint: string;
  scale?: {
    gradient: string;
    labels: [string, string, string];
    unit: string;
  };
}

function getGibsLayerUrl(key: Exclude<NasaFilterKey, 'none'>, date: GibsMosaicDate): string {
  switch (key) {
    case 'precip':
      return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/${date}T00:00:00Z/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`;
    case 'soil':
      return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/SMAP_L4_Analyzed_Root_Zone_Soil_Moisture/default/${date}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`;
    case 'lst':
      return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_Land_Surface_Temp_Night/default/${date}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png`;
    case 'ndvi':
      return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_L3_NDVI_16Day/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png`;
    case 'water':
      return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_Bands721/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
  }
}

export function ParcelMap({
  lat: selectedLat,
  lon: selectedLon,
  language,
  focusZoom = 0,
  cameraState: externalCameraState,
  parcels = [],
  focusedParcel = null,
  diagnosis = null,
  pendingPolygon = null,
  externalDrawTrigger = 0,
  externalLocateTrigger = 0,
  onSelectCoords,
  onSelectParcel,
  onPolygonComplete,
}: ParcelMapProps) {
  // Neutral internal coordinates only; never select or analyze this fallback.
  const internalCameraState = useRef<{ center: [number, number]; zoom: number; consumedFocus: number }>({ center: [15, 0], zoom: 2, consumedFocus: 0 });
  const cameraState = externalCameraState ?? internalCameraState;
  const lat = selectedLat ?? 0;
  const lon = selectedLon ?? 0;
  const hasSelection = selectedLat !== null && selectedLon !== null;
  const [mapZoom, setMapZoom] = useState(2);
  const [baseMap, setBaseMap] = useState<BaseMapKey>('osm');
  const [activeFilter, setActiveFilter] = useState<NasaFilterKey>('none');
  const [mosaicDate, setMosaicDate] = useState<GibsMosaicDate>('2026-07-01');
  const [layerOpacity, setLayerOpacity] = useState<number>(0.7);
  const [controlsOpen, setControlsOpen] = useState<boolean>(false);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [draftVertices, setDraftVertices] = useState<[number, number][]>([]);
  const [locatedPoint, setLocatedPoint] = useState<{
    lat: number;
    lon: number;
    accuracyM: number;
  } | null>(null);
  const [locateError, setLocateError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawOverlayRef = useRef<HTMLDivElement | null>(null);
  const locateOverlayRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const locateControlRef = useRef<LocateControl | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);
  const parcelGroupRef = useRef<L.LayerGroup | null>(null);
  const thematicGroupRef = useRef<L.LayerGroup | null>(null);
  const drawGroupRef = useRef<L.LayerGroup | null>(null);
  const baseLayersRef = useRef<Record<BaseMapKey, L.TileLayer> | null>(null);
  const overlayLayersRef = useRef<Record<Exclude<NasaFilterKey, 'none'>, L.TileLayer> | null>(null);

  const onSelectRef = useRef(onSelectCoords);
  onSelectRef.current = onSelectCoords;
  const onSelectParcelRef = useRef(onSelectParcel);
  onSelectParcelRef.current = onSelectParcel;
  const isDrawingRef = useRef(isDrawing);
  isDrawingRef.current = isDrawing;
  const languageRef = useRef(language);
  languageRef.current = language;
  const lastDrawTriggerRef = useRef(externalDrawTrigger);
  const lastLocateTriggerRef = useRef(externalLocateTrigger);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    });
    const satelliteLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Esri World Imagery',
        maxZoom: 18,
      },
    );
    const topoLayer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenTopoMap',
      maxZoom: 17,
    });

    const gibsPrecip = L.tileLayer(getGibsLayerUrl('precip', '2026-07-01'), {
      opacity: 0.55,
      maxNativeZoom: 6,
      maxZoom: 9,
      className: 'gibs-layer',
      attribution: 'NASA GPM IMERG',
    });
    const gibsSoil = L.tileLayer(getGibsLayerUrl('soil', '2026-07-01'), {
      opacity: 0.55,
      maxNativeZoom: 6,
      maxZoom: 9,
      className: 'gibs-layer',
      attribution: 'NASA SMAP L4 Soil Moisture',
    });
    const gibsLst = L.tileLayer(getGibsLayerUrl('lst', '2026-07-01'), {
      opacity: 0.55,
      maxNativeZoom: 7,
      maxZoom: 10,
      className: 'gibs-layer',
      attribution: 'NASA MODIS LST Night',
    });
    const gibsNdvi = L.tileLayer(getGibsLayerUrl('ndvi', '2026-07-01'), {
      opacity: 0.55,
      maxNativeZoom: 9,
      maxZoom: 12,
      className: 'gibs-layer',
      attribution: 'NASA MODIS NDVI 16-Day',
    });
    const gibsWater = L.tileLayer(getGibsLayerUrl('water', '2026-07-01'), {
      opacity: 0.55,
      maxNativeZoom: 9,
      maxZoom: 12,
      className: 'gibs-layer',
      attribution: 'NASA MODIS Bands 7-2-1',
    });

    const map = L.map(containerRef.current, { layers: [osmLayer], minZoom: 2, worldCopyJump: true }).setView(cameraState.current.center, cameraState.current.zoom);
    const rememberView = () => {
      const center = map.getCenter();
      cameraState.current = { ...cameraState.current, center: [center.lat, center.lng], zoom: map.getZoom() };
    };
    map.on('moveend zoomend', rememberView);
    map.on('zoomend', () => setMapZoom(map.getZoom()));
    setMapZoom(map.getZoom());
    const thematicGroup = L.layerGroup().addTo(map);
    const parcelGroup = L.layerGroup().addTo(map);
    const drawGroup = L.layerGroup().addTo(map);
    const pinMarker = L.marker([lat, lon]);

    const locateControl = new LocateControl({
      position: 'topleft',
      setView: 'once',
      flyTo: false,
      keepCurrentZoomLevel: false,
      initialZoomLevel: 16,
      drawCircle: true,
      drawMarker: false,
      showPopup: false,
      locateOptions: {
        enableHighAccuracy: true,
        maximumAge: 15000,
        timeout: 12000,
      },
      strings: {
        title: tr(languageRef.current, 'Usar mi ubicación', 'Use my location'),
      },
      onLocationError: () => {
        setLocateError(
          tr(
            languageRef.current,
            'No pudimos acceder a tu ubicación GPS. Puedes tocar el mapa o dibujar tu parcela.',
            'Could not access GPS location. You can click the map or draw your field.',
          ),
        );
      },
    }).addTo(map);

    map.on('locationfound', (e: L.LocationEvent) => {
      const locLat = Number(e.latlng.lat.toFixed(5));
      const locLon = Number(e.latlng.lng.toFixed(5));
      const accuracyM = Math.round(e.accuracy || 0);
      setLocateError(null);
      setLocatedPoint({ lat: locLat, lon: locLon, accuracyM });
      pinMarker.setLatLng([locLat, locLon]);
      map.setView([locLat, locLon], Math.max(map.getZoom(), 16));
      onSelectRef.current(locLat, locLon);
    });

    map.on('locationerror', () => {
      setLocateError(
        tr(
          languageRef.current,
          'Ubicación no disponible o permiso denegado.',
          'Location unavailable or permission denied.',
        ),
      );
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (isDrawingRef.current) {
        const vLat = Number(e.latlng.lat.toFixed(6));
        const vLon = Number(e.latlng.lng.toFixed(6));
        setDraftVertices((prev) => [...prev, [vLat, vLon]]);
        return;
      }
      const nextLat = Number(e.latlng.lat.toFixed(4));
      const nextLon = Number(e.latlng.lng.toFixed(4));
      setLocatedPoint(null);
      onSelectRef.current(nextLat, nextLon);
    });

    mapRef.current = map;
    locateControlRef.current = locateControl;
    pinMarkerRef.current = pinMarker;
    parcelGroupRef.current = parcelGroup;
    thematicGroupRef.current = thematicGroup;
    drawGroupRef.current = drawGroup;
    baseLayersRef.current = {
      osm: osmLayer,
      satellite: satelliteLayer,
      topo: topoLayer,
    };
    overlayLayersRef.current = {
      precip: gibsPrecip,
      soil: gibsSoil,
      lst: gibsLst,
      ndvi: gibsNdvi,
      water: gibsWater,
    };

    const resizeObserver = new ResizeObserver(() => map.invalidateSize());
    resizeObserver.observe(containerRef.current);
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 80);

    return () => {
      resizeObserver.disconnect();
      window.clearTimeout(resizeTimer);
      rememberView();
      locateControl.stop();
      map.remove();
      mapRef.current = null;
      locateControlRef.current = null;
      pinMarkerRef.current = null;
      parcelGroupRef.current = null;
      thematicGroupRef.current = null;
      drawGroupRef.current = null;
      baseLayersRef.current = null;
      overlayLayersRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (drawOverlayRef.current) {
      L.DomEvent.disableClickPropagation(drawOverlayRef.current);
      L.DomEvent.disableScrollPropagation(drawOverlayRef.current);
    }
    if (locateOverlayRef.current) {
      L.DomEvent.disableClickPropagation(locateOverlayRef.current);
      L.DomEvent.disableScrollPropagation(locateOverlayRef.current);
    }
  });

  useEffect(() => {
    const map = mapRef.current;
    const bases = baseLayersRef.current;
    if (!map || !bases) return;

    (Object.keys(bases) as BaseMapKey[]).forEach((key) => {
      const layer = bases[key];
      if (key === baseMap) {
        if (!map.hasLayer(layer)) {
          layer.addTo(map);
          layer.bringToBack();
        }
      } else if (map.hasLayer(layer)) {
        map.removeLayer(layer);
      }
    });
  }, [baseMap]);

  useEffect(() => {
    const overlays = overlayLayersRef.current;
    if (!overlays) return;
    (Object.keys(overlays) as Array<Exclude<NasaFilterKey, 'none'>>).forEach((key) => {
      overlays[key].setUrl(getGibsLayerUrl(key, mosaicDate));
    });
  }, [mosaicDate]);

  useEffect(() => {
    const map = mapRef.current;
    const overlays = overlayLayersRef.current;
    if (!map || !overlays) return;

    (Object.keys(overlays) as Array<Exclude<NasaFilterKey, 'none'>>).forEach((key) => {
      const layer = overlays[key];
      if (key === activeFilter) {
        layer.setOpacity(layerOpacity);
        if (!map.hasLayer(layer)) layer.addTo(map);
      } else if (map.hasLayer(layer)) {
        map.removeLayer(layer);
      }
    });
  }, [activeFilter, layerOpacity]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = isDrawing ? 'crosshair' : '';
  }, [isDrawing]);

  function startDrawingPolygon() {
    locateControlRef.current?.stop();
    setIsDrawing(true);
    setDraftVertices([]);
    setLocatedPoint(null);
    setLocateError(null);
    setControlsOpen(false);
    setBaseMap('satellite');
    const map = mapRef.current;
    if (map && hasSelection) {
      map.setView([lat, lon], Math.max(map.getZoom(), 15));
    }
  }

  function cancelDrawingPolygon() {
    setIsDrawing(false);
    setDraftVertices([]);
  }

  function handleContinueDrawn() {
    if (draftVertices.length < 3) return;
    const areaHa = computePolygonAreaHa(draftVertices);
    const [cLat, cLon] = computePolygonCentroid(draftVertices);
    onPolygonComplete?.(draftVertices, areaHa, cLat, cLon, false);
    setIsDrawing(false);
    setDraftVertices([]);
  }

  function triggerGeolocation() {
    if (isDrawing) {
      cancelDrawingPolygon();
    }
    setLocateError(null);
    if (locateControlRef.current) {
      locateControlRef.current.start();
    } else if (mapRef.current) {
      mapRef.current.locate({ setView: true, maxZoom: 16, enableHighAccuracy: true });
    }
  }

  function handleUseLocatedPoint() {
    if (!locatedPoint) return;
    const provisionalPoly = buildProvisionalSquarePolygon(locatedPoint.lat, locatedPoint.lon, 1.0);
    onPolygonComplete?.(provisionalPoly, 1.0, locatedPoint.lat, locatedPoint.lon, true);
    locateControlRef.current?.stop();
    setLocatedPoint(null);
  }

  useEffect(() => {
    if (externalDrawTrigger > 0 && externalDrawTrigger !== lastDrawTriggerRef.current) {
      lastDrawTriggerRef.current = externalDrawTrigger;
      startDrawingPolygon();
    }
  }, [externalDrawTrigger]);

  useEffect(() => {
    if (externalLocateTrigger > 0 && externalLocateTrigger !== lastLocateTriggerRef.current) {
      lastLocateTriggerRef.current = externalLocateTrigger;
      triggerGeolocation();
    }
  }, [externalLocateTrigger]);

  useEffect(() => {
    const group = drawGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!isDrawing || draftVertices.length === 0) return;

    if (draftVertices.length >= 3) {
      L.polygon(draftVertices, {
        color: '#d97706',
        weight: 2.5,
        fillColor: '#fde047',
        fillOpacity: 0.28,
        dashArray: '6 4',
        interactive: false,
      }).addTo(group);
    } else if (draftVertices.length === 2) {
      L.polyline(draftVertices, {
        color: '#d97706',
        weight: 2.5,
        dashArray: '6 4',
        interactive: false,
      }).addTo(group);
    }

    draftVertices.forEach((pt, idx) => {
      L.circleMarker(pt, {
        radius: idx === 0 ? 7 : 5,
        color: '#92400e',
        weight: 2,
        fillColor: idx === 0 ? '#f59e0b' : '#fef3c7',
        fillOpacity: 1,
        interactive: false,
      })
        .bindTooltip(`${idx + 1}`, { permanent: true, direction: 'top', offset: [0, -6] })
        .addTo(group);
    });
  }, [draftVertices, isDrawing]);

  useEffect(() => {
    const group = parcelGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const focusedId = focusedParcel?.id ?? null;

    parcels.forEach((p) => {
      const isFocused = p.id === focusedId;
      const polyVerts = getEffectivePolygon(p, p.lat, p.lon);
      const areaHa = p.area_ha ?? computePolygonAreaHa(polyVerts);

      const poly = L.polygon(polyVerts, {
        color: isFocused ? '#a3e635' : '#fafafa',
        opacity: isFocused ? 1 : 0.6,
        weight: isFocused ? 2 : 1,
        fillColor: '#a3e635',
        fillOpacity: isFocused ? 0.05 : 0,
        dashArray: p.polygon && p.polygon.length >= 3 ? undefined : '5 4',
        interactive: !isDrawing,
      });
      poly.bindTooltip(`${p.name} · ${areaHa} ha`, {
        direction: 'top',
        sticky: true,
      });
      poly.on('click', (e: L.LeafletMouseEvent) => {
        if (isDrawingRef.current) return;
        L.DomEvent.stopPropagation(e);
        onSelectParcelRef.current?.(p.id);
      });
      poly.addTo(group);

      const marker = L.marker([p.lat, p.lon], {
        icon: parcelMarkerIcon(isFocused),
        title: p.name,
        alt: p.name,
        keyboard: !isDrawing,
        interactive: !isDrawing,
        zIndexOffset: isFocused ? 100 : 0,
      });
      const label = document.createElement('span');
      label.textContent = `${p.name} · ${areaHa} ha`;
      marker.bindTooltip(label, { direction: 'top' });
      marker.on('click', (e: L.LeafletMouseEvent) => {
        if (isDrawingRef.current) return;
        L.DomEvent.stopPropagation(e);
        onSelectParcelRef.current?.(p.id);
      });
      marker.addTo(group);
    });

    if (pendingPolygon && pendingPolygon.length >= 3) {
      L.polygon(pendingPolygon, {
        color: '#d97706',
        weight: 2.5,
        fillColor: '#fde047',
        fillOpacity: 0.24,
        dashArray: '5 4',
        interactive: false,
      }).addTo(group);
    }
  }, [parcels, focusedParcel?.id, isDrawing, pendingPolygon]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = pinMarkerRef.current;
    if (!map || !marker) return;
    marker.setLatLng([lat, lon]);
    if (hasSelection && focusZoom > cameraState.current.consumedFocus && !isDrawingRef.current) {
      cameraState.current.consumedFocus = focusZoom;
      const target: [number, number] = [lat, lon];
      const zoom = Math.max(map.getZoom(), 14);
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.setView(target, zoom);
      else map.flyTo(target, zoom, { duration: 2 });
    }
  }, [lat, lon, hasSelection, focusZoom, cameraState]);

  const filterOptions: FilterOptionConfig[] = [
    {
      key: 'none',
      label: tr(language, 'Sin capa NASA (Solo mapa base)', 'No NASA layer (Base map only)'),
      shortLabel: tr(language, 'Solo mapa', 'Base map'),
      icon: MapIcon,
      color: '#1b4332',
      hint: tr(
        language,
        'Haz clic en el mapa para fijar coordenadas o elige una capa satelital NASA arriba.',
        'Click the map to set coordinates or pick a NASA satellite overlay above.',
      ),
    },
    {
      key: 'precip',
      label: tr(language, 'Lluvia satelital (GPM IMERG)', 'Satellite rain (GPM IMERG)'),
      shortLabel: tr(language, 'Lluvia GPM', 'Rain GPM'),
      icon: CloudRain,
      color: '#2563eb',
      hint: tr(
        language,
        'IMERG: tasa de lluvia medida por constelación satelital GPM en la fecha del mosaico.',
        'IMERG: GPM satellite constellation rainfall rate for the selected mosaic date.',
      ),
      scale: {
        gradient: 'linear-gradient(90deg, #e0f2fe 0%, #38bdf8 35%, #2563eb 70%, #7e22ce 100%)',
        labels: ['0 mm/h', '5 mm/h', '15+ mm/h'],
        unit: 'IMERG',
      },
    },
    {
      key: 'soil',
      label: tr(language, 'Humedad del suelo (NASA SMAP L4)', 'Soil moisture (NASA SMAP L4)'),
      shortLabel: tr(language, 'Humedad SMAP', 'SMAP Moisture'),
      icon: Sprout,
      color: '#0d9488',
      hint: tr(
        language,
        'SMAP L4: humedad en la zona de raíces (0–100 cm) de un modelo NASA que asimila el radiómetro SMAP.',
        'SMAP L4: root-zone (0–100 cm) moisture from a NASA model assimilating the SMAP radiometer.',
      ),
      scale: {
        gradient: 'linear-gradient(90deg, #fef3c7 0%, #99f6e4 45%, #0d9488 75%, #115e59 100%)',
        labels: [
          tr(language, '15% Seco', '15% Dry'),
          tr(language, '45% Óptimo', '45% Optimal'),
          tr(language, '80%+ Húmedo', '80%+ Wet'),
        ],
        unit: 'SMAP L4',
      },
    },
    {
      key: 'lst',
      label: tr(language, 'Heladas / Calor nocturno (MODIS LST)', 'Night Temp / Frost (MODIS LST)'),
      shortLabel: tr(language, 'Temp. MODIS', 'Temp. MODIS'),
      icon: Snowflake,
      color: '#ea580c',
      hint: tr(
        language,
        'LST: temperatura superficial nocturna útil para detectar bolsillos de helada.',
        'LST: nighttime land surface temperature indicating frost pockets or heat.',
      ),
      scale: {
        gradient: 'linear-gradient(90deg, #1d4ed8 0%, #06b6d4 35%, #f59e0b 70%, #dc2626 100%)',
        labels: [
          tr(language, '-10 °C Helada', '-10 °C Frost'),
          '+10 °C',
          tr(language, '+25 °C Cálido', '+25 °C Warm'),
        ],
        unit: 'LST',
      },
    },
    {
      key: 'ndvi',
      label: tr(language, 'Verdor vegetal (MODIS NDVI 16d)', 'Vegetation greenness (MODIS NDVI)'),
      shortLabel: tr(language, 'Verdor NDVI', 'Greenness NDVI'),
      icon: Sprout,
      color: '#15803d',
      hint: tr(
        language,
        'NDVI: qué tan cubierto y verde está el cultivo/pasto (mosaico 16 días) frente a suelo desnudo.',
        'NDVI: crop/pasture vegetative cover (16-day mosaic) versus bare ground.',
      ),
      scale: {
        gradient: 'linear-gradient(90deg, #b45309 0%, #eab308 35%, #84cc16 65%, #15803d 100%)',
        labels: [
          tr(language, '0.0 Desnudo', '0.0 Bare'),
          tr(language, '0.4 Medio', '0.4 Moderate'),
          tr(language, '0.8+ Denso', '0.8+ Dense'),
        ],
        unit: 'NDVI',
      },
    },
    {
      key: 'water',
      label: tr(language, 'Agua y suelos húmedos (Bandas 7-2-1)', 'Water & wet soils (Bands 7-2-1)'),
      shortLabel: tr(language, 'Agua 7-2-1', 'Water 7-2-1'),
      icon: Droplets,
      color: '#4f46e5',
      hint: tr(
        language,
        'Combinación infrarroja 7-2-1 para distinguir agua superficial, humedad y suelo seco.',
        'SWIR-NIR Bands 7-2-1 highlighting surface water, moist soil, and dry land.',
      ),
      scale: {
        gradient: 'linear-gradient(90deg, #dc2626 0%, #f59e0b 40%, #38bdf8 70%, #1e3a8a 100%)',
        labels: [
          tr(language, 'Seco', 'Dry'),
          tr(language, 'Equilibrio', 'Balanced'),
          tr(language, 'Húmedo', 'Wet'),
        ],
        unit: '7-2-1',
      },
    },
  ];

  const activeConfig = filterOptions.find((opt) => opt.key === activeFilter) ?? filterOptions[0];

  const fieldReadout = (() => {
    if (!diagnosis || activeFilter === 'none') return null;
    switch (activeFilter) {
      case 'precip':
        return tr(
          language,
          `Lluvia 30a: ${diagnosis.annual_precip_mm} mm/año · ${diagnosis.dry_months.length}m secos`,
          `30y Rain: ${diagnosis.annual_precip_mm} mm/yr · ${diagnosis.dry_months.length} dry mo`,
        );
      case 'soil':
        return tr(
          language,
          `Raíz: ${Math.round(diagnosis.avg_soil_moisture_root * 100)}% · Sup: ${Math.round(diagnosis.avg_soil_moisture_top * 100)}%`,
          `Root: ${Math.round(diagnosis.avg_soil_moisture_root * 100)}% · Top: ${Math.round(diagnosis.avg_soil_moisture_top * 100)}%`,
        );
      case 'lst':
        return tr(
          language,
          `T media: ${diagnosis.annual_temp_mean_c} °C · Heladas: ${diagnosis.frost_risk_months.length}m`,
          `Mean T: ${diagnosis.annual_temp_mean_c} °C · Frost: ${diagnosis.frost_risk_months.length}m`,
        );
      case 'ndvi': {
        const ndviVal = diagnosis.historical_correlation?.latest_ndvi;
        const ndviDate = diagnosis.historical_correlation?.latest_ndvi_date;
        return tr(
          language,
          `Sentinel-2 NDVI: ${ndviVal !== null && ndviVal !== undefined ? ndviVal.toFixed(2) : 'N/D'}${ndviDate ? ` (${ndviDate})` : ''}`,
          `Sentinel-2 NDVI: ${ndviVal !== null && ndviVal !== undefined ? ndviVal.toFixed(2) : 'N/A'}${ndviDate ? ` (${ndviDate})` : ''}`,
        );
      }
      case 'water': {
        const bal = diagnosis.annual_water_balance_mm;
        const balText = bal > 0 ? `+${bal}` : `${bal}`;
        return tr(
          language,
          `Balance hídrico: ${balText} mm · ET₀: ${diagnosis.annual_et_mm} mm`,
          `Water balance: ${balText} mm · ET₀: ${diagnosis.annual_et_mm} mm`,
        );
      }
      default:
        return null;
    }
  })();

  useEffect(() => {
    const group = thematicGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!hasSelection || activeFilter === 'none') return;

    const ring = L.circle([lat, lon], {
      radius: 9000,
      color: activeConfig.color,
      weight: 2.5,
      fillColor: activeConfig.color,
      fillOpacity: 0.16,
      dashArray: activeFilter === 'water' ? '6 4' : undefined,
      interactive: false,
    });

    if (fieldReadout) {
      ring.bindTooltip(fieldReadout, {
        permanent: true,
        direction: 'right',
        offset: [14, 0],
      });
    }

    ring.addTo(group);
  }, [lat, lon, hasSelection, activeFilter, activeConfig.color, fieldReadout]);

  const stopMapPropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const selectClassName =
    'h-8 w-full cursor-pointer rounded-md border border-border bg-surface px-2 text-xs font-medium text-fg focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15';

  return (
    <section
      aria-label={tr(language, 'Mapa satelital de la parcela', 'Satellite parcel map')}
      className="map-workspace flex h-full min-h-0 flex-col justify-between bg-surface-3"
    >
      {locateError && (
        <p className="mt-2 rounded-lg border border-warn/30 bg-warn-soft px-3 py-1.5 text-xs text-warn" role="status">
          {locateError}
        </p>
      )}

      {/* Map canvas with in-map floating Layer/Filter selector, Polygon Draw bar & explicit date legend */}
      <div className="map-shell mt-3 flex-1">
        <div id="map" ref={containerRef} />
        <div className="map-compact-controls absolute right-3 top-3 z-[1002] flex max-w-[calc(100%-64px)] items-start gap-2" onClick={stopMapPropagation} onMouseDown={stopMapPropagation} onDoubleClick={stopMapPropagation}>
          {!isDrawing && <button type="button" onClick={startDrawingPolygon} className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-fg"><PenTool className="h-3.5 w-3.5"/>{tr(language,'Crear parcela','Create field')}</button>}
          <div className="w-56 rounded-md bg-surface text-fg shadow-sm">
            <button type="button" aria-expanded={controlsOpen} onClick={()=>setControlsOpen(v=>!v)} className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold"><span className="flex items-center gap-1.5"><Layers className="h-3.5 w-3.5"/>{tr(language,'Capas y filtros','Layers & filters')}</span>{controlsOpen ? '−' : '+'}</button>
            {controlsOpen && <div className="space-y-2 border-t border-border p-2 text-xs">
              <label className="block">{tr(language,'Mapa base','Basemap')}<select value={baseMap} onChange={e=>setBaseMap(e.target.value as BaseMapKey)} className={selectClassName}><option value="osm">OpenStreetMap</option><option value="satellite">{tr(language,'Satélite','Satellite')}</option><option value="topo">{tr(language,'Relieve','Terrain')}</option></select></label>
              <label className="block">NASA GIBS<select value={activeFilter} onChange={e=>setActiveFilter(e.target.value as NasaFilterKey)} className={selectClassName}>{filterOptions.map(opt=><option key={opt.key} value={opt.key}>{opt.shortLabel}</option>)}</select></label>
              {activeFilter !== 'none' && <><label className="block">{tr(language,'Fecha de imagen','Image date')}<select value={mosaicDate} onChange={e=>setMosaicDate(e.target.value as GibsMosaicDate)} className={selectClassName}>{['2026-07-01','2026-02-15','2025-07-01'].map(d=><option key={d}>{d}</option>)}</select></label><label className="flex items-center gap-2">{tr(language,'Opacidad','Opacity')}<input aria-label={tr(language,'Opacidad','Opacity')} type="range" min="0" max="1" step="0.05" value={layerOpacity} onChange={e=>setLayerOpacity(Number(e.target.value))} className="min-w-0 flex-1 accent-green-700"/></label></>}
            </div>}
          </div>
        </div>
        {!isDrawing && pendingPolygon && <div className="map-draft-readout absolute bottom-8 left-3 z-[1001] rounded bg-surface px-3 py-2 text-xs text-fg">{tr(language,'Parcela dibujada','Drawn field')} · {computePolygonAreaHa(pendingPolygon).toFixed(2)} ha <span className="text-muted">· {tr(language,'Borrador sin guardar','Unsaved draft')}</span></div>}


        {activeFilter !== 'none' && mapZoom > (overlayLayersRef.current?.[activeFilter].options.maxZoom ?? Infinity) && <div role="status" className="map-layer-warning absolute bottom-8 right-3 z-[1002] max-w-[260px] rounded-md bg-surface px-3 py-2 text-xs text-fg shadow-sm">{tr(language, 'Aleja el mapa para ver esta capa (~10 km/píxel)', 'Zoom out to see this layer (~10 km/pixel)')}</div>}
        {/* Geolocation confirmation card */}
        {locatedPoint && !isDrawing && (
          <div
            ref={locateOverlayRef}
            onClick={stopMapPropagation}
            onMouseDown={stopMapPropagation}
            onDoubleClick={stopMapPropagation}
            className="absolute left-12 right-2.5 top-2.5 z-[1001] max-w-[460px] rounded-lg border border-primary/25 bg-surface/95 p-3 shadow-md backdrop-blur-xs space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-fg">
                  {tr(language, 'Ubicación detectada', 'Location detected')} ({locatedPoint.lat.toFixed(4)},{' '}
                  {locatedPoint.lon.toFixed(4)})
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {tr(
                    language,
                    `Precisión aprox. ±${locatedPoint.accuracyM} m · Genera una parcela provisional de ~1 ha editable.`,
                    `Approx. accuracy ±${locatedPoint.accuracyM} m · Creates an editable ~1 ha provisional plot.`,
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr(language, 'Cerrar aviso de ubicación', 'Dismiss location')}
                onClick={() => {
                  locateControlRef.current?.stop();
                  setLocatedPoint(null);
                }}
                className="rounded p-1 text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUseLocatedPoint}
                className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1.5 text-xs font-bold text-primary-fg hover:bg-primary-hover cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{tr(language, 'Usar esta ubicación (~1 ha)', 'Use this location (~1 ha)')}</span>
              </button>
              <button
                type="button"
                onClick={startDrawingPolygon}
                className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-fg hover:bg-surface-2 cursor-pointer"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>{tr(language, 'Dibujar linderos aquí', 'Draw boundary here')}</span>
              </button>
            </div>
          </div>
        )}

        {/* In-map top-left drawing bar when tracing parcel boundaries */}
        {isDrawing && (
          <div
            ref={drawOverlayRef}
            onClick={stopMapPropagation}
            onMouseDown={stopMapPropagation}
            onDoubleClick={stopMapPropagation}
            className="map-drawing-controls absolute left-12 top-2.5 right-2.5 z-[1001] max-w-[540px] rounded-lg border border-warn/30 bg-surface/95 p-2.5 shadow-md backdrop-blur-xs space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg">
                <PenTool className="h-3.5 w-3.5 text-warn" />
                {tr(
                  language,
                  'Toca las esquinas de tu parcela',
                  'Click the corners of your field',
                )}
              </span>
              <span className="rounded bg-warn-soft px-2 py-0.5 font-mono text-xs font-semibold text-warn tabular-nums">
                {draftVertices.length} pts ·{' '}
                {draftVertices.length >= 3
                  ? `${computePolygonAreaHa(draftVertices).toFixed(2)} ha`
                  : '0.00 ha'}{' '}
                · {computePolygonPerimeterM(draftVertices)} m
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={draftVertices.length === 0}
                onClick={() => setDraftVertices((prev) => prev.slice(0, -1))}
                className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-semibold text-fg hover:bg-surface-2 disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                {tr(language, 'Deshacer', 'Undo')}
              </button>
              <button
                type="button"
                disabled={draftVertices.length === 0}
                onClick={() => setDraftVertices([])}
                className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-semibold text-fg hover:bg-surface-2 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                {tr(language, 'Limpiar', 'Clear')}
              </button>
              <button
                type="button"
                onClick={cancelDrawingPolygon}
                className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-semibold text-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
              >
                <X className="h-3 w-3" />
                {tr(language, 'Cancelar', 'Cancel')}
              </button>

              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={draftVertices.length < 3}
                  onClick={handleContinueDrawn}
                  className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs font-bold text-primary-fg hover:bg-primary-hover disabled:opacity-40 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  {tr(
                    language,
                    `Terminar (${draftVertices.length >= 3 ? computePolygonAreaHa(draftVertices).toFixed(2) : '0.00'} ha)`,
                    `Finish (${draftVertices.length >= 3 ? computePolygonAreaHa(draftVertices).toFixed(2) : '0.00'} ha)`,
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
