import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Crosshair,
  MapPin,
  Pencil,
  PenTool,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { tr } from '../i18n';
import { buildProvisionalSquarePolygon, computePolygonAreaHa } from '../lib/parcelGeometry';
import type {
  CropKey,
  IrrigationType,
  Language,
  Parcel,
  PriorityType,
  SoilTextureType,
} from '../types';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

interface ParcelPanelProps {
  language: Language;
  parcels: Parcel[];
  focusedParcelId: string | null;
  selectedLat: number;
  selectedLon: number;
  parcelStatus: string;
  forceOpenNewForm?: number;
  pendingPolygon?: [number, number][] | null;
  pendingAreaHa?: number | null;
  isEstimatedArea?: boolean;
  onSelectCoords: (lat: number, lon: number, zoom?: boolean) => void;
  onFocusParcel: (id: string) => void;
  onSaveParcel: (payload: Omit<Parcel, 'id'>) => Promise<void>;
  onUpdateParcel: (id: string, payload: Omit<Parcel, 'id'>) => Promise<void>;
  onDeleteParcel: (id: string) => Promise<void>;
  onClearPendingPolygon?: () => void;
  onRequestDrawPolygon?: () => void;
  onRequestLocate?: () => void;
  onRunAnalysis: () => void;
}

const selectClass =
  'flex h-9 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function monthFromIsoDate(isoDate: string): number | null {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return null;
  const month = Number(parts[1]);
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : null;
}

function fallbackDateFromMonth(month: number | null | undefined): string {
  if (!month || month < 1 || month > 12) return getTodayIsoDate();
  const year = new Date().getFullYear();
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

function getRegionBadge(parcel: Parcel, language: Language): string | null {
  if (Math.abs(parcel.lat - -12.065) < 0.08 && Math.abs(parcel.lon - -75.2049) < 0.08) {
    return tr(language, 'Sierra · Secano', 'Andes · Rainfed');
  }
  if (Math.abs(parcel.lat - -5.1945) < 0.08 && Math.abs(parcel.lon - -80.6328) < 0.08) {
    return tr(language, 'Costa · Riego', 'Coast · Irrigated');
  }
  return null;
}

export function ParcelPanel({
  language,
  parcels,
  focusedParcelId,
  selectedLat,
  selectedLon,
  parcelStatus,
  forceOpenNewForm = 0,
  pendingPolygon = null,
  pendingAreaHa = null,
  isEstimatedArea = false,
  onSelectCoords,
  onFocusParcel,
  onSaveParcel,
  onUpdateParcel,
  onDeleteParcel,
  onClearPendingPolygon,
  onRequestDrawPolygon,
  onRequestLocate,
  onRunAnalysis,
}: ParcelPanelProps) {
  const [showNewForm, setShowNewForm] = useState(false);
  const [editingParcelId, setEditingParcelId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [parcelName, setParcelName] = useState('');
  const [currentCrop, setCurrentCrop] = useState<CropKey>('potato_continuous');
  const [irrigation, setIrrigation] = useState<IrrigationType>('rainfed');
  const [soilTexture, setSoilTexture] = useState<SoilTextureType>('unknown');
  const [priority, setPriority] = useState<PriorityType>('water');
  const [hasLivestock, setHasLivestock] = useState(false);
  const [areaHa, setAreaHa] = useState('1.0');
  const [plantingDate, setPlantingDate] = useState(() => getTodayIsoDate());
  const [saving, setSaving] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const lastForceTriggerRef = useRef(forceOpenNewForm);

  const cropShortLabels: Record<CropKey, string> = {
    maize_continuous: tr(language, 'Maíz', 'Maize'),
    potato_continuous: tr(language, 'Papa', 'Potato'),
    wheat_continuous: tr(language, 'Trigo', 'Wheat'),
    rice_continuous: tr(language, 'Arroz', 'Rice'),
    mixed_vegetables: tr(language, 'Hortalizas', 'Vegetables'),
    quinoa_andina: tr(language, 'Quinua andina', 'Andean quinoa'),
    legume_rotation: tr(language, 'Leguminosas', 'Legumes'),
    root_crops: tr(language, 'Raíces y remolacha', 'Root crops'),
    tomato_solanaceae: tr(language, 'Tomate', 'Tomato'),
    cucurbits: tr(language, 'Zapallo y sandía', 'Squash and watermelon'),
    forage_grass: tr(language, 'Forrajes y pastos', 'Forage grasses'),
    agroforestry_fruit: tr(language, 'Frutales agroforestales', 'Agroforestry fruit'),

  };

  function defaultParcelName(): string {
    return tr(language, `Parcela ${parcels.length + 1}`, `Field ${parcels.length + 1}`);
  }

  function resetFormFields(nextArea?: number | null) {
    setParcelName(defaultParcelName());
    setCurrentCrop('potato_continuous');
    setIrrigation('rainfed');
    setSoilTexture('unknown');
    setPriority('water');
    setHasLivestock(false);
    setAreaHa(nextArea && nextArea > 0 ? String(nextArea) : '1.0');
    setPlantingDate(getTodayIsoDate());
  }

  useEffect(() => {
    if (forceOpenNewForm > 0 && forceOpenNewForm !== lastForceTriggerRef.current) {
      lastForceTriggerRef.current = forceOpenNewForm;
      if (editingParcelId) {
        if (pendingAreaHa && pendingAreaHa > 0) {
          setAreaHa(String(pendingAreaHa));
        }
        setShowNewForm(true);
      } else {
        resetFormFields(pendingAreaHa);
        setShowNewForm(true);
      }
      window.setTimeout(() => {
        nameInputRef.current?.focus();
      }, 60);
    }
  }, [forceOpenNewForm, pendingAreaHa, editingParcelId]);

  useEffect(() => {
    if (pendingPolygon && pendingPolygon.length >= 3 && pendingAreaHa && pendingAreaHa > 0) {
      setAreaHa(String(pendingAreaHa));
    }
  }, [pendingPolygon, pendingAreaHa]);

  function startNewParcel() {
    if (showNewForm && !editingParcelId) {
      setShowNewForm(false);
      return;
    }
    setEditingParcelId(null);
    resetFormFields(pendingAreaHa);
    setShowNewForm(true);
  }

  function startEditParcel(parcel: Parcel) {
    onClearPendingPolygon?.();
    setEditingParcelId(parcel.id);
    setParcelName(parcel.name);
    setCurrentCrop(parcel.current_crop);
    setIrrigation(parcel.irrigation);
    setSoilTexture(parcel.soil_texture);
    setPriority(parcel.priority);
    setHasLivestock(Boolean(parcel.has_livestock));
    const resolvedArea =
      parcel.area_ha && parcel.area_ha > 0
        ? parcel.area_ha
        : parcel.polygon && parcel.polygon.length >= 3
          ? computePolygonAreaHa(parcel.polygon)
          : 1.0;
    setAreaHa(String(resolvedArea));
    setPlantingDate(parcel.planting_date || fallbackDateFromMonth(parcel.planting_month));
    onSelectCoords(parcel.lat, parcel.lon, true);
    setShowNewForm(true);
  }

  function cancelForm() {
    setEditingParcelId(null);
    onClearPendingPolygon?.();
    resetFormFields();
    setShowNewForm(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedAreaRaw = areaHa.trim() ? Number(areaHa) : 1.0;
      const safeArea =
        Number.isFinite(parsedAreaRaw) && parsedAreaRaw >= 0.01 ? parsedAreaRaw : 1.0;
      const resolvedDate = plantingDate.trim() || null;
      const derivedMonth = resolvedDate ? monthFromIsoDate(resolvedDate) : null;
      const existingParcel = editingParcelId
        ? parcels.find((p) => p.id === editingParcelId)
        : undefined;

      let resolvedPolygon: [number, number][] | null;
      if (pendingPolygon && pendingPolygon.length >= 3) {
        resolvedPolygon = isEstimatedArea
          ? buildProvisionalSquarePolygon(selectedLat, selectedLon, safeArea)
          : pendingPolygon;
      } else if (editingParcelId) {
        resolvedPolygon = existingParcel?.polygon ?? null;
      } else {
        resolvedPolygon = buildProvisionalSquarePolygon(selectedLat, selectedLon, safeArea);
      }

      const payload: Omit<Parcel, 'id'> = {
        name: parcelName.trim() || defaultParcelName(),
        lat: selectedLat,
        lon: selectedLon,
        current_crop: currentCrop,
        irrigation,
        soil_texture: soilTexture,
        priority,
        has_livestock: hasLivestock,
        area_ha: safeArea,
        planting_date: resolvedDate,
        planting_month: derivedMonth,
        polygon: resolvedPolygon,
      };
      if (editingParcelId) {
        await onUpdateParcel(editingParcelId, payload);
      } else {
        await onSaveParcel(payload);
      }
      setEditingParcelId(null);
      onClearPendingPolygon?.();
      resetFormFields();
      setShowNewForm(false);
    } finally {
      setSaving(false);
    }
  }

  const editingParcel = editingParcelId
    ? parcels.find((p) => p.id === editingParcelId) ?? null
    : null;
  const hasMeasuredPolygon = Boolean(
    (pendingPolygon && pendingPolygon.length >= 3 && !isEstimatedArea) ||
      (!pendingPolygon && editingParcel?.polygon && editingParcel.polygon.length >= 3),
  );
  const showEstimatedNotice = !hasMeasuredPolygon && (isEstimatedArea || !editingParcelId);

  return (
    <section
      id="workspaceControls"
      aria-label={tr(language, 'Selector y registro de parcela', 'Field selector and form')}
      className="rounded-xl border border-border bg-surface p-4 space-y-3"
    >
      <div className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-fg sm:text-sm">
              {tr(language, 'Tus parcelas', 'Your fields')}
            </span>
            <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs font-semibold text-muted tabular-nums">
              {parcels.length}/20
            </span>
            {parcelStatus && (
              <span
                className="rounded bg-surface-2 px-2 py-0.5 text-xs font-medium text-accent"
                role="status"
              >
                {parcelStatus}
              </span>
            )}
          </div>

          {parcels.length > 0 && (
            <button
              type="button"
              onClick={onRunAnalysis}
              disabled={!focusedParcelId}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{tr(language, 'Actualizar análisis NASA', 'Refresh NASA analysis')}</span>
            </button>
          )}
        </div>

        {/* Zero-parcel Map-First CTA bar */}
        {parcels.length === 0 && !showNewForm && (
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-primary/40/35 bg-surface-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-fg">
                {tr(
                  language,
                  'Empieza ubicando o dibujando tu parcela en el mapa',
                  'Start by locating or drawing your field on the map',
                )}
              </p>
              <p className="text-xs text-muted">
                {tr(
                  language,
                  'Traza los linderos reales sobre el satélite o usa tu GPS para calcular agua, suelo y gemelo 3D.',
                  'Trace your field boundary on satellite view or use GPS to compute water, soil, and the 3D twin.',
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onRequestDrawPolygon && (
                <Button type="button" size="sm" onClick={onRequestDrawPolygon}>
                  <PenTool className="h-3.5 w-3.5" />
                  <span>{tr(language, 'Dibuja tu parcela', 'Draw your field')}</span>
                </Button>
              )}
              {onRequestLocate && (
                <Button type="button" size="sm" variant="outline" onClick={onRequestLocate}>
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>{tr(language, 'Usar mi ubicación', 'Use my location')}</span>
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={startNewParcel}>
                <Plus className="h-3.5 w-3.5" />
                <span>{tr(language, 'Ingresar datos', 'Enter details')}</span>
              </Button>
            </div>
          </div>
        )}

        {/* Saved fields chips */}
        {parcels.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-2"
            aria-label={tr(language, 'Tus campos', 'Your fields')}
          >
            {parcels.map((parcel) => {
              const isFocused = parcel.id === focusedParcelId;
              const confirmingDelete = confirmDeleteId === parcel.id;
              const regionBadge = getRegionBadge(parcel, language);

              return (
                <div
                  key={parcel.id}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 transition-colors ${
                    isFocused
                      ? 'border-primary/40 bg-accent-soft'
                      : 'border-border bg-surface-2 hover:bg-surface-2'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onFocusParcel(parcel.id);
                    }}
                    aria-pressed={isFocused}
                    className="flex flex-wrap items-center gap-1.5 text-left cursor-pointer"
                  >
                    <MapPin
                      className={`h-4 w-4 shrink-0 ${
                        isFocused ? 'text-accent' : 'text-muted'
                      }`}
                    />
                    <span
                      className={`text-xs sm:text-sm ${
                        isFocused ? 'font-bold text-fg' : 'font-semibold text-fg'
                      }`}
                    >
                      {parcel.name}
                    </span>
                    {regionBadge && (
                      <span className="rounded bg-surface px-1.5 py-0.5 text-xs font-semibold text-accent">
                        {regionBadge}
                      </span>
                    )}
                    <span className="font-mono text-xs text-muted">
                      · {cropShortLabels[parcel.current_crop]}
                      {parcel.area_ha ? ` · ${parcel.area_ha} ha` : ''}
                      {parcel.planting_date ? ` · ${parcel.planting_date}` : ''}
                    </span>
                  </button>

                  {confirmingDelete ? (
                    <div className="ml-1 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void onDeleteParcel(parcel.id);
                        }}
                        className="rounded bg-danger px-2 py-0.5 text-xs font-semibold text-bg hover:bg-danger cursor-pointer"
                      >
                        {tr(language, 'Borrar', 'Delete')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        aria-label={tr(language, 'Cancelar borrado', 'Cancel delete')}
                        className="rounded border border-border bg-surface p-1 text-muted hover:text-fg cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="ml-1 flex items-center gap-0.5">
                      <button
                        type="button"
                        title={tr(language, 'Editar campo', 'Edit field')}
                        aria-label={tr(language, `Editar ${parcel.name}`, `Edit ${parcel.name}`)}
                        onClick={() => startEditParcel(parcel)}
                        className="rounded p-1 text-muted hover:bg-surface/80 hover:text-fg cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title={tr(language, 'Eliminar campo', 'Delete field')}
                        aria-label={tr(language, `Eliminar ${parcel.name}`, `Delete ${parcel.name}`)}
                        onClick={() => setConfirmDeleteId(parcel.id)}
                        className="rounded p-1 text-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={startNewParcel}
              disabled={parcels.length >= 20 && !editingParcelId}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-primary/40/45 bg-surface px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent-soft disabled:opacity-50 cursor-pointer sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>{tr(language, 'Nuevo campo', 'New field')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Minimal Form Drawer */}
      {showNewForm && (
        <form onSubmit={handleSave} className="mt-2 space-y-3 border-t border-border pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold text-fg sm:text-sm">
                {editingParcelId
                  ? tr(language, 'Editar parcela', 'Edit field')
                  : tr(language, 'Completar datos de tu parcela', 'Complete your field details')}
              </h3>
              <span className="rounded border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs text-accent tabular-nums">
                {selectedLat.toFixed(4)}, {selectedLon.toFixed(4)}
              </span>
              {showEstimatedNotice && (
                <span className="rounded bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">
                  {tr(language, 'Área estimada (~1 ha) · editable', 'Estimated area (~1 ha) · editable')}
                </span>
              )}
              {hasMeasuredPolygon && (
                <span className="rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                  {tr(language, 'Área calculada desde polígono', 'Area measured from polygon')}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onRequestDrawPolygon && (
                <button
                  type="button"
                  onClick={onRequestDrawPolygon}
                  className="inline-flex items-center gap-1 rounded border border-border bg-surface-2 px-2 py-1 text-xs font-semibold text-accent hover:bg-accent-soft cursor-pointer"
                >
                  <PenTool className="h-3 w-3" />
                  <span>
                    {hasMeasuredPolygon || editingParcelId
                      ? tr(language, 'Redibujar linderos', 'Redraw boundary')
                      : tr(language, 'Dibujar en mapa', 'Draw on map')}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={cancelForm}
                className="text-xs font-semibold text-muted hover:text-fg cursor-pointer"
              >
                {tr(language, 'Cerrar', 'Close')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <Label htmlFor="parcelName" className="text-xs">
                {tr(language, 'Nombre de la parcela', 'Field name')}
              </Label>
              <Input
                ref={nameInputRef}
                id="parcelName"
                type="text"
                maxLength={80}
                required
                className="h-9 text-xs"
                value={parcelName}
                onChange={(e) => setParcelName(e.target.value)}
                placeholder={defaultParcelName()}
              />
            </div>

            <div>
              <Label htmlFor="currentCrop" className="text-xs">
                {tr(language, 'Semilla / cultivo', 'Seed / crop')}
              </Label>
              <select
                id="currentCrop"
                className={selectClass}
                value={currentCrop}
                onChange={(e) => setCurrentCrop(e.target.value as CropKey)}
              >
                <option value="potato_continuous">{tr(language, 'Papa', 'Potato')}</option>
                <option value="maize_continuous">{tr(language, 'Maíz', 'Maize')}</option>
                <option value="wheat_continuous">{tr(language, 'Trigo / cereal', 'Wheat')}</option>
                <option value="rice_continuous">{tr(language, 'Arroz', 'Rice')}</option>
                <option value="mixed_vegetables">{tr(language, 'Hortalizas', 'Vegetables')}</option>
                <option value="quinoa_andina">{tr(language, 'Quinua andina', 'Andean quinoa')}</option>
                <option value="legume_rotation">{tr(language, 'Leguminosas', 'Legumes')}</option>
                <option value="root_crops">{tr(language, 'Raíces y remolacha', 'Root crops')}</option>
                <option value="tomato_solanaceae">{tr(language, 'Tomate', 'Tomato')}</option>
                <option value="cucurbits">{tr(language, 'Zapallo y sandía', 'Squash and watermelon')}</option>
                <option value="forage_grass">{tr(language, 'Forrajes y pastos', 'Forage grasses')}</option>
                <option value="agroforestry_fruit">{tr(language, 'Frutales agroforestales', 'Agroforestry fruit')}</option>

              </select>
            </div>

            <div>
              <Label htmlFor="plantingDate" className="text-xs">
                {tr(language, 'Fecha de siembra', 'Planting date')}
              </Label>
              <Input
                id="plantingDate"
                required
                type="date"
                className="h-9 text-xs"
                value={plantingDate}
                onChange={(e) => setPlantingDate(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="irrigation" className="text-xs">
                {tr(language, 'Riego continuo', 'Irrigation')}
              </Label>
              <select
                id="irrigation"
                className={selectClass}
                value={irrigation}
                onChange={(e) => setIrrigation(e.target.value as IrrigationType)}
              >
                <option value="irrigated">
                  {tr(language, 'Sí, riego continuo', 'Yes, continuous irrigation')}
                </option>
                <option value="rainfed">{tr(language, 'Solo lluvia', 'Rainfed only')}</option>
                <option value="limited">
                  {tr(language, 'Riego ocasional', 'Occasional irrigation')}
                </option>
              </select>
            </div>

            <div>
              <Label htmlFor="areaHa" className="text-xs">
                {hasMeasuredPolygon
                  ? tr(language, 'Área del polígono (ha)', 'Polygon area (ha)')
                  : tr(language, 'Área estimada (ha)', 'Estimated area (ha)')}
              </Label>
              <Input
                id="areaHa"
                type="number"
                min={0.01}
                max={100000}
                step="any"
                readOnly={hasMeasuredPolygon}
                className={`h-9 text-xs tabular-nums ${hasMeasuredPolygon ? 'bg-surface-2 text-muted' : ''}`}
                value={areaHa}
                onChange={(e) => setAreaHa(e.target.value)}
                placeholder="1.0"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <details className="group rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold text-fg hover:text-fg">
                <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                <span>{tr(language, 'Ajustes opcionales', 'Optional settings')}</span>
              </summary>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <Label htmlFor="soilTexture" className="text-xs">
                    {tr(language, 'Tipo de tierra', 'Soil type')}
                  </Label>
                  <select
                    id="soilTexture"
                    className={selectClass}
                    value={soilTexture}
                    onChange={(e) => setSoilTexture(e.target.value as SoilTextureType)}
                  >
                    <option value="unknown">{tr(language, 'No sé', 'Unknown')}</option>
                    <option value="loam">{tr(language, 'Franca', 'Loam')}</option>
                    <option value="sandy">{tr(language, 'Arenosa', 'Sandy')}</option>
                    <option value="clay">{tr(language, 'Arcillosa', 'Clay')}</option>
                  </select>
                </div>

                <div>
                  <Label htmlFor="priority" className="text-xs">
                    {tr(language, 'Prioridad', 'Priority')}
                  </Label>
                  <select
                    id="priority"
                    className={selectClass}
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PriorityType)}
                  >
                    <option value="water">{tr(language, 'Ahorrar agua', 'Save water')}</option>
                    <option value="soil_health">{tr(language, 'Cuidar suelo', 'Soil health')}</option>
                    <option value="pest_disruption">{tr(language, 'Menos plagas', 'Fewer pests')}</option>
                    <option value="forage_income">
                      {tr(language, 'Pasto / Forraje', 'Pasture / Forage')}
                    </option>
                  </select>
                </div>

                <div className="flex items-end">
                  <label
                    htmlFor="hasLivestock"
                    className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-fg"
                  >
                    <input
                      type="checkbox"
                      id="hasLivestock"
                      className="h-3.5 w-3.5 rounded border-border accent-primary"
                      checked={hasLivestock}
                      onChange={(e) => setHasLivestock(e.target.checked)}
                    />
                    <span>{tr(language, 'Tengo ganado', 'I raise livestock')}</span>
                  </label>
                </div>
              </div>
            </details>

            <Button type="submit" size="sm" disabled={saving}>
              <Plus className="h-3.5 w-3.5" />
              {saving
                ? tr(language, 'Guardando...', 'Saving...')
                : editingParcelId
                  ? tr(language, 'Guardar cambios', 'Save changes')
                  : tr(language, 'Guardar parcela', 'Save field')}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
