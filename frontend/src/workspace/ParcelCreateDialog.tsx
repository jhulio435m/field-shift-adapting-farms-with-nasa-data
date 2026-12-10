import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { tr } from '../i18n';
import type { CropKey, IrrigationType } from '../types';
import type { useWorkspace } from './useWorkspace';

const crops: [CropKey,string,string][] = [
 ['maize_continuous','Maíz','Maize'],['potato_continuous','Papa','Potato'],['wheat_continuous','Trigo','Wheat'],['rice_continuous','Arroz','Rice'],['mixed_vegetables','Hortalizas mixtas','Mixed vegetables'],['quinoa_andina','Quinua','Quinoa'],['legume_rotation','Leguminosas','Legumes'],['root_crops','Raíces','Root crops'],['tomato_solanaceae','Tomate','Tomato'],['cucurbits','Zapallo / sandía','Squash / watermelon'],['forage_grass','Forrajes','Forage grasses'],['agroforestry_fruit','Frutales','Fruit trees'],
];
export function ParcelCreateDialog({workspace:w}: {workspace: ReturnType<typeof useWorkspace>}) {
 const [name,setName]=useState(''); const [crop,setCrop]=useState<CropKey>('maize_continuous');
 const [date,setDate]=useState(''); const [irrigation,setIrrigation]=useState<IrrigationType>('rainfed');
 const [busy,setBusy]=useState(false);
 const t=(es:string,en:string)=>tr(w.language,es,en);
 return <Dialog.Root open={Boolean(w.pendingPolygon?.length)} onOpenChange={open=>{if(!open&&!busy){w.setPendingPolygon(null);w.setPendingAreaHa(null);}}}>
  <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[2000] bg-bg/60"/>
   <Dialog.Content onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onPointerDownOutside={e=>e.preventDefault()} className="fixed left-1/2 top-1/2 z-[2001] max-h-[90dvh] w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-surface p-5 text-fg shadow-xl">
    <Dialog.Title className="text-lg font-bold">{t('Definir parcela','Define field')}</Dialog.Title>
    <Dialog.Description className="mb-4 text-xs text-muted">{w.pendingAreaHa?.toFixed(2)} ha · {t('Completa los datos de siembra.','Complete the planting details.')}</Dialog.Description>
    <form className="space-y-3" onSubmit={async e=>{e.preventDefault();if(!w.pendingPolygon||busy||w.selectedLat===null||w.selectedLon===null)return;setBusy(true);try{const ok=await w.handleSaveParcel({name:name.trim(),lat:w.selectedLat,lon:w.selectedLon,current_crop:crop,planting_date:date,planting_month:Number(date.slice(5,7)),polygon:w.pendingPolygon,area_ha:w.pendingAreaHa,irrigation,soil_texture:'unknown',priority:'water',has_livestock:false});if(ok){setName('');setDate('');}}finally{setBusy(false);}}}>
      <div><Label htmlFor="new-field-name">{t('Nombre','Name')}</Label><Input id="new-field-name" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></div>
      <div><Label htmlFor="new-field-crop">{t('Cultivo / tipo de semilla','Crop / seed type')}</Label><select id="new-field-crop" value={crop} onChange={e=>setCrop(e.target.value as CropKey)} className="h-10 w-full rounded-md border border-border px-2 text-sm">{crops.map(([id,es,en])=><option key={id} value={id}>{t(es,en)}</option>)}</select></div>
      <div><Label htmlFor="new-field-date">{t('Fecha de siembra','Planting date')}</Label><Input id="new-field-date" required type="date" value={date} onChange={e=>setDate(e.target.value)}/></div>
      <div><Label htmlFor="new-field-water">{t('Riego','Irrigation')}</Label><select id="new-field-water" value={irrigation} onChange={e=>setIrrigation(e.target.value as IrrigationType)} className="h-10 w-full rounded-md border border-border px-2 text-sm"><option value="rainfed">{t('Solo lluvia','Rainfed')}</option><option value="limited">{t('Riego limitado','Limited irrigation')}</option><option value="irrigated">{t('Con riego','Irrigated')}</option></select></div>
      {w.parcelStatus&&<p role="status" className="text-xs text-muted">{w.parcelStatus}</p>}
      <div className="flex justify-end gap-2"><Dialog.Close asChild><Button type="button" variant="outline" disabled={busy}>{t('Cancelar','Cancel')}</Button></Dialog.Close><Button type="submit" disabled={busy||!name.trim()}>{busy?t('Guardando…','Saving…'):t('Guardar parcela','Save field')}</Button></div>
    </form>
   </Dialog.Content>
  </Dialog.Portal>
 </Dialog.Root>;
}
