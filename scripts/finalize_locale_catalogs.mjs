/** Calendar labels come from Intl, not ambiguous machine translations of "May". */
import fs from 'node:fs';
const root='backend/app/data/locales/';
const definitions=JSON.parse(fs.readFileSync(root+'languages.json','utf8'));
const fullEnglish=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat('en-US',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,15))));
const shortEnglish=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat('en-US',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,15))));
const months={};
for(const lang of definitions){
  const full=Array.from({length:12},(_,i)=>lang.code==='qu'?String(i+1).padStart(2,'0'):new Intl.DateTimeFormat(lang.formatLocale,{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,15))));
  const short=Array.from({length:12},(_,i)=>lang.code==='qu'?String(i+1).padStart(2,'0'):new Intl.DateTimeFormat(lang.formatLocale,{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,15))));
  months[lang.code]={full,short,rangeWord:({pt:'a',fr:'à',hi:'से',sw:'hadi',qu:'–',es:'a',en:'to'})[lang.code]};
  const file=root+lang.code+'.json';
  if(['es','en'].includes(lang.code)||!fs.existsSync(file))continue;
  const doc=JSON.parse(fs.readFileSync(file,'utf8'));
  fullEnglish.forEach((text,i)=>doc.translations[text]=full[i]);shortEnglish.forEach((text,i)=>doc.translations[text]=short[i]);
  doc.review_status='Machine-assisted draft. Native-speaker and agricultural review pending.';
  if(lang.code==='qu')doc.requested_variant='Southern Quechua, Cusco-Collao; regional validation pending. Gregorian month labels are numeric.';
  fs.writeFileSync(file,JSON.stringify(doc,null,2)+'\n');
}
fs.writeFileSync(root+'months.json',JSON.stringify(months,null,2)+'\n');
console.log('Calendar labels and translation provenance updated');
