import { Loader2, PenLine, Play } from 'lucide-react';
import { ParcelCreateDialog } from './ParcelCreateDialog';
import { KpiStrip } from './KpiStrip';

import { ParcelMap } from '../components/ParcelMap';
import { tr } from '../i18n';

import { useWorkspace } from '../workspace/useWorkspace';

export function WorkspaceMap({ workspace }: { workspace: ReturnType<typeof useWorkspace> }) {
 const { demoLoading, drawTrigger, focusZoom, focusedParcel, handleFocusParcel, handlePolygonComplete, handleSelectCoords, isContingencySnapshot, language, lastData, locateTrigger, pendingPolygon, profile, selectedLat, selectedLon,  snapshotTimestamp, setDemoPickerOpen, setDrawTrigger } = workspace;
 if (!profile) return null;
 const best = lastData ? [...lastData.strategies].filter((s) => !s.is_current).sort((a, b) => b.fit_score - a.fit_score)[0] : undefined;
 return (<div className="map-stage relative h-full"> <ParcelCreateDialog workspace={workspace}/> <ParcelMap
                    lat={selectedLat}
                    lon={selectedLon}
                    language={language}
                    focusZoom={focusZoom}
                    cameraState={workspace.mapCameraRef}
                    parcels={profile.parcels}
                    focusedParcel={focusedParcel}
                    diagnosis={lastData?.diagnosis ?? null}
                    pendingPolygon={pendingPolygon}
                    externalDrawTrigger={drawTrigger}
                    externalLocateTrigger={locateTrigger}
                    onSelectCoords={(lat, lon) => handleSelectCoords(lat, lon, false)}
                    onSelectParcel={handleFocusParcel}
                    onPolygonComplete={handlePolygonComplete}
                  />
    <KpiStrip data={lastData} language={language} isContingency={isContingencySnapshot} snapshotDate={snapshotTimestamp} />
    {best && (
      <div id="tour-recommendation" data-tour="recommendation" className="absolute bottom-4 left-4 z-[1001] max-w-sm rounded-xl border border-border bg-surface/70 p-3 shadow-2xl backdrop-blur">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">{tr(language, 'Rotación recomendada', 'Recommended rotation')}</div>
        <div className="mt-0.5 text-sm font-bold text-fg">{best.name} <span className="text-accent">{Math.round(best.fit_score)}/100</span></div>
        <p className="mt-1 line-clamp-3 text-xs text-muted">{best.why_suggested_farmer}</p>
      </div>
    )}
    {profile.parcels.length === 0 && (
      <div className="pointer-events-none absolute inset-0 z-[1100] flex items-center justify-center p-4">
        <div className="pointer-events-auto max-w-xs space-y-3 rounded-xl border border-border bg-surface/90 p-5 text-center shadow-2xl backdrop-blur">
          <p className="text-sm font-bold text-fg">{tr(language, 'Tu mapa está vacío', 'Your map is empty')}</p>
          <p className="text-xs text-muted">{tr(language, 'Dibuja tu parcela en cualquier lugar del mundo, o mira una demo en otro continente.', 'Draw your field anywhere in the world, or watch a demo on another continent.')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => setDrawTrigger((n) => n + 1)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-fg transition hover:bg-primary-hover">
              <PenLine className="h-4 w-4" />
              {tr(language, 'Crear parcela', 'Create field')}
            </button>
            <button type="button" onClick={() => setDemoPickerOpen(true)} disabled={demoLoading} className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-4 py-2 text-xs font-semibold text-fg transition hover:border-border-strong disabled:opacity-60">
              {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {tr(language, 'Ver demo', 'Watch demo')}
            </button>
          </div>
        </div>
      </div>
    )}
  </div>);
}
