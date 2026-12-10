

import { lazy, Suspense } from 'react';
const KusiSimulator = lazy(() => import('../components/KusiSimulator').then(m => ({ default: m.KusiSimulator })));
const PanelSkeleton = () => <div role="status" aria-label="Loading panel" className="h-64 rounded-lg bg-surface-2 animate-pulse" />;


import { ParcelPanel } from '../components/ParcelPanel';

import { tr } from '../i18n';

import { useWorkspace } from '../workspace/useWorkspace';

export function WorkspaceTools({ workspace }: { workspace: ReturnType<typeof useWorkspace> }) {
 const { analysisLoading, focusedParcel, focusedParcelId, handleDeleteParcel, handleFocusParcel, handleSaveParcel, handleSelectCoords, handleUpdateParcel, isEstimatedArea, language, lastData, newFormTrigger, parcelStatus, pendingAreaHa, pendingPolygon, profile, rainDeltaPct, runAnalysis, selectedLat, selectedLon, setDrawTrigger, setIsEstimatedArea, setLocateTrigger, setPendingAreaHa, setPendingPolygon, setWorkspaceView, tempDeltaC, viewMode, workspaceView } = workspace;
 if (!profile || selectedLat === null || selectedLon === null) return null;
 return (<>              {workspaceView !== 'field' && <aside className={`z-20 ${workspaceView === 'kusi' ? '' : 'order-first '}flex h-full w-[min(390px,calc(100vw-76px))] shrink-0 flex-col overflow-hidden border-l border-border bg-surface-3 shadow-2xl`}>
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-fg-2">{({fit:tr(language,'Aptitud de cultivos','Crop fit'),yield:tr(language,'Parcelas y semillas','Fields & seed'),whatif:tr(language,'Escenarios','What-if'),twin:tr(language,'Gemelo digital','Digital twin'),kusi:'YachaBot',field:''})[workspaceView]}</span>
                  <button type="button" onClick={() => setWorkspaceView('field')} className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-3 hover:text-fg">{tr(language,'Cerrar','Close')}</button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-3"><Suspense fallback={<PanelSkeleton />}>
                {workspaceView === 'yield' ? <ParcelPanel
                  language={language}
                  parcels={profile.parcels}
                  focusedParcelId={focusedParcelId}
                  selectedLat={selectedLat}
                  selectedLon={selectedLon}
                  parcelStatus={parcelStatus}
                  forceOpenNewForm={newFormTrigger}
                  pendingPolygon={pendingPolygon}
                  pendingAreaHa={pendingAreaHa}
                  isEstimatedArea={isEstimatedArea}
                  onSelectCoords={handleSelectCoords}
                  onFocusParcel={handleFocusParcel}
                  onSaveParcel={async payload => { await handleSaveParcel(payload); }}
                  onUpdateParcel={handleUpdateParcel}
                  onDeleteParcel={async id => { await handleDeleteParcel(id); }}
                  onClearPendingPolygon={() => {
                    setPendingPolygon(null);
                    setPendingAreaHa(null);
                    setIsEstimatedArea(false);
                  }}
                  onRequestDrawPolygon={() => {
                    setDrawTrigger((n) => n + 1);
                    document.getElementById('map')?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'center',
                    });
                  }}
                  onRequestLocate={() => {
                    setLocateTrigger((n) => n + 1);
                    document.getElementById('map')?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'center',
                    });
                  }}
                  onRunAnalysis={() =>
                    void runAnalysis(focusedParcelId, rainDeltaPct, tempDeltaC, language, true)
                  }
                /> : null}
                {workspaceView === 'kusi' && <KusiSimulator
                  language={language}
                  viewMode={viewMode}
                  diagnosis={lastData?.diagnosis ?? null}
                  loading={analysisLoading}
                  strategies={lastData?.strategies ?? []}
                  parcel={focusedParcel}
                  botConfig={profile.bot_config}
                  csrfToken={profile.csrf}
                  cachedEvidence={workspace.isContingencySnapshot}
                  capturedAt={workspace.snapshotTimestamp}
                  rainDeltaPct={rainDeltaPct}
                  tempDeltaC={tempDeltaC}
                />}
                </Suspense></div>
              </aside>}</>);
}
