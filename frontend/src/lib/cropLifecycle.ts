import catalog from '../../../data/agronomy/crop-lifecycles.json';
import type { CropKey } from '../types';

// Broad groups and regional cultivars must not silently inherit another species' cycle.
const references: Partial<Record<CropKey,string>> = {
  maize_continuous: 'Maize grain', potato_continuous: 'Potato',
  wheat_continuous: 'Barley/Oats/Wheat', rice_continuous: 'Rice',
  tomato_solanaceae: 'Tomato',
};
export function getCropLifecycle(crop: CropKey | undefined) {
  const name = crop ? references[crop] : undefined;
  const reference = catalog.crops.find(c => c.crop === name && c.scope === 'global_indicative');
  if (!reference) return null;
  const profiles = catalog.stage_profiles.filter(p => p.crop.replace(/,/g,'') === reference.crop);
  const duration = (reference.period_days_min + reference.period_days_max) / 2;
  const stageLengths = profiles.length ? ['initial_days','development_days','mid_season_days','late_season_days'].map(key => profiles.reduce((sum,p)=>sum+p[key as 'initial_days'],0)/profiles.length) : null;
  return { ...reference, duration, stageLengths };
}
export function lifecycleAtDay(crop: CropKey | undefined, days: number) {
  const reference = getCropLifecycle(crop);
  if (!reference) return {reference:null,stage:1 as 1|2|3|4,growth:0.08,status:'undefined' as const};
  const age = Math.max(0,days);
  const status = age > reference.period_days_max ? 'beyond_reference' : age >= reference.period_days_min ? 'harvest_window' : 'growing';
  const lengths = reference.stageLengths;
  let stage: 1|2|3|4 = 1;
  if (lengths) {
    let end=0;
    for(let i=0;i<4;i++){end+=lengths[i];stage=(i+1) as 1|2|3|4;if(age<end)break;}
  } else stage=Math.min(4,Math.floor(age/reference.duration*4)+1) as 1|2|3|4;
  // Illustrative canopy scale; FAO periods do not define measured plant height.
  const growth=0.08+0.92*Math.min(1,age/reference.duration);
  return {reference,stage,growth,status};
}
