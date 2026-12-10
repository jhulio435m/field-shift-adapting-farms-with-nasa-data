import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { PenLine, Play } from 'lucide-react';
import { tr } from '../i18n';
import { Parcel3DView } from '../components/Parcel3DView';
import type { useWorkspace } from './useWorkspace';

export function DigitalTwinWorkspace({ workspace: w }: { workspace: ReturnType<typeof useWorkspace> }) {
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(true);
  const [selected, setSelected] = useState(false);
  const [query, setQuery] = useState('');
  const parcels = w.profile?.parcels ?? [];
  const visibleParcels = parcels.filter(p => p.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <div className="relative h-full min-h-0 w-full">
    <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="absolute left-4 top-4 z-30 rounded-lg bg-surface px-3 py-2 text-xs text-fg">{tr(w.language, "Parcelas", "Fields")} · {w.profile?.parcels.length ?? 0}</button>
    <aside hidden={!open} aria-label={tr(w.language, "Seleccionar parcela", "Select field")} className="absolute inset-0 z-40 overflow-y-auto bg-surface-3 p-5 sm:p-8">
      {selected && <button type="button" onClick={()=>setOpen(false)} className="float-right rounded-md border border-border px-3 py-2 text-xs text-fg-2">{tr(w.language, 'Volver al visor', 'Back to viewer')}</button>}
      <button type="button" onClick={()=>{setQuery('');void w.refreshParcels();}} className="float-right rounded border border-border px-3 py-2 text-xs text-fg-2">{tr(w.language,'Actualizar lista','Refresh list')}</button>
      <h1 className="mb-2 text-2xl font-bold text-fg">{tr(w.language, "Parcelas · Gemelo 3D", "Fields · 3D Digital Twin")}</h1>
      <p className="mb-3 text-xs text-muted">{tr(w.language, "Selecciona una parcela para explorar su clima y evolución simulada.", "Select a field to explore its climate and simulated growth.")}</p>
      {w.parcelStatus && <p role="status" className="mb-3 text-xs text-muted">{w.parcelStatus}</p>}
      <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label={tr(w.language, "Buscar parcela", "Search fields")} placeholder={tr(w.language, "Buscar parcela…", "Search fields…")} className="mb-6 w-full max-w-lg rounded-md border border-border bg-surface-2 px-3 py-2.5 text-sm text-fg placeholder:text-subtle" />
      {parcels.length > 0 && visibleParcels.length === 0 && <p className="mb-3 text-xs text-muted">{tr(w.language, "No hay parcelas guardadas que coincidan.", "No matching saved fields.")}</p>}
      {parcels.length === 0 && (
        <div className="max-w-lg space-y-3 rounded-xl border border-border bg-surface p-5">
          <p className="text-sm font-bold text-fg">{tr(w.language, "Aún no tienes parcelas", "You have no fields yet")}</p>
          <p className="text-xs leading-relaxed text-muted">{tr(w.language, "El gemelo 3D se abre sobre una parcela. Créala dibujando su contorno en el mapa (en cualquier lugar del mundo) o carga una parcela de ejemplo en otro continente.", "The 3D twin opens on a field. Create one by drawing its outline on the map (anywhere in the world) or load a sample field on another continent.")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={()=>{w.setWorkspaceView('field');w.setDrawTrigger(n=>n+1);}} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-fg hover:bg-primary-hover"><PenLine className="h-4 w-4"/>{tr(w.language, "Crear parcela", "Create field")}</button>
            <button type="button" onClick={()=>w.setDemoPickerOpen(true)} disabled={w.demoLoading} className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-4 py-2 text-xs font-semibold text-fg hover:border-border-strong disabled:opacity-60"><Play className="h-4 w-4"/>{tr(w.language, "Ver demo", "Watch demo")}</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{visibleParcels.map(p => <div key={p.id} className="rounded-lg border border-border"><button key={p.id} type="button" onClick={()=>{w.handleFocusParcel(p.id);setSelected(true);setOpen(false);}} aria-pressed={p.id===w.focusedParcelId} className={`w-full min-h-32 rounded-lg border p-5 text-left ${p.id===w.focusedParcelId ? 'border-primary bg-primary/10' : 'border-border hover:bg-surface-3'}`}><strong className="block text-xs text-fg">{p.name}</strong><span className="text-[11px] text-muted">{p.area_ha ?? '—'} ha · {p.lat.toFixed(3)}, {p.lon.toFixed(3)}</span></button><button type="button" onClick={()=>setDeleting(p.id)} className="mb-3 ml-5 rounded px-2 py-1 text-xs text-danger hover:bg-danger-soft">{tr(w.language,"Eliminar","Delete")}</button></div>)}</div>
    </aside>
    <div className="absolute right-4 top-4 z-20 max-w-[45%] rounded bg-surface/80 px-3 py-2 text-[10px] text-fg-2">{tr(w.language, 'Climatología mensual · efectos ilustrativos · crecimiento no predictivo', 'Monthly climatology · illustrative effects · non-predictive growth')}</div>
    <Dialog.Root open={deleting !== null} onOpenChange={value=>{if(!value&&!busy)setDeleting(null);}}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[2000] bg-bg/70"/><Dialog.Content onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onPointerDownOutside={e=>e.preventDefault()} className="fixed left-1/2 top-1/2 z-[2001] w-[min(380px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-surface p-5 text-fg shadow-xl"><Dialog.Title className="font-bold">{tr(w.language,'Eliminar parcela','Delete field')}</Dialog.Title><Dialog.Description className="my-3 text-sm text-muted">{parcels.find(p=>p.id===deleting)?.name} · {tr(w.language,'Esta acción elimina la parcela guardada.','This removes the saved field.')}</Dialog.Description><p role="status" className="text-xs text-warn">{w.parcelStatus}</p><div className="flex justify-end gap-3"><Dialog.Close disabled={busy} className="px-3 py-2 text-sm">{tr(w.language,'Cancelar','Cancel')}</Dialog.Close><button disabled={busy} type="button" onClick={async()=>{if(!deleting)return;setBusy(true);try{const ok = await w.handleDeleteParcel(deleting);if(ok){setSelected(false);setDeleting(null);}}finally{setBusy(false);}}} className="rounded bg-danger px-3 py-2 text-sm text-bg disabled:opacity-50">{busy?tr(w.language,'Eliminando…','Deleting…'):tr(w.language,'Eliminar','Delete')}</button></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    <div className="h-full min-h-0 min-w-0">
      {w.analysisError && <p role="alert" className="mb-2 text-xs text-warn">{w.analysisError}</p>}
      {selected && w.selectedLat !== null && w.selectedLon !== null && <Parcel3DView key={w.focusedParcelId} language={w.language} parcel={w.focusedParcel} lat={w.selectedLat} lon={w.selectedLon} diagnosis={w.lastData?.diagnosis ?? null} analysisLoading={w.analysisLoading} analysisFailed={Boolean(w.analysisError)} strategies={w.lastData?.strategies ?? []} rainDeltaPct={w.rainDeltaPct} />}
    </div>
  </div>;
}
