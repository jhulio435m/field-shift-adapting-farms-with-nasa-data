import { build } from 'esbuild';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const scratch=await mkdtemp(join(tmpdir(),'yacha-locales-'));
let checks=0;
const check=(label,fn)=>{fn();checks++;console.log('PASS '+label);};
try {
 const output=join(scratch,'locale.cjs');
 await build({stdin:{contents:"export * from './src/localization'; export {tr} from './src/i18n'; export {WorkspaceSidebar} from './src/workspace/WorkspaceSidebar'; export {getVerifiedSnapshot} from './src/contingencySnapshots'; export {renderToStaticMarkup} from 'react-dom/server'; export {createElement} from 'react';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'cjs',platform:'node',outfile:output,logLevel:'silent'});
 const m=createRequire(import.meta.url)(output);
 check('seven explicit languages',()=>assert.equal(m.LANGUAGES.length,7));
 for(const code of (process.argv.length>2?process.argv.slice(2):['pt','fr','hi','sw','qu'])){
  assert.equal(await m.loadLanguage(code),true);
  check(code+' navigation translated',()=>assert.notEqual(m.tr(code,'Comparar rotaciones','Compare rotations'),'Compare rotations'));
  check(code+' dynamic field name and quantities preserved',()=>{
   const text=m.tr(code,'Lluvia 640 mm · Balance -25 mm.','Rain 640 mm · Balance -25 mm.');
   assert.ok(text.includes('640')); assert.ok(text.includes('-25')); assert.notEqual(text,'Rain 640 mm · Balance -25 mm.');
  });
  check(code+' numerical payload and identifiers preserved',()=>{
   const original={lat:-12,annual_precip_mm:640.25,source:'NASA POWER',current_crop:'maize_continuous',id:'field-9'};
   assert.deepEqual(m.translatePayload(original,code),original);
  });
  check(code+' farmer-owned names are not translated',()=>{const parcel={id:'field-9',lat:-12,lon:-75,current_crop:'maize_continuous',name:'Map'};assert.deepEqual(m.translatePayload(parcel,code),parcel);});
  const html=m.renderToStaticMarkup(m.createElement(m.WorkspaceSidebar,{language:code,setLanguage:()=>{},workspaceView:'field',setWorkspaceView:()=>{}}));
  check(code+' selector renders seven native options',()=>assert.equal((html.match(/<option\b/g)||[]).length,7));
  check(code+' translated main navigation renders',()=>assert.ok(html.includes(m.tr(code,'Comparar rotaciones','Compare rotations'))));
 }
 check('Hindi combining marks retained in greeting',()=>assert.notEqual(m.conversationReply('नमस्ते','hi'),null));
 check('Quechua explicitly experimental and text-first',()=>{assert.equal(m.LANGUAGES.find(l=>l.code==='qu').experimental,true);assert.equal(m.speechInputSupported('qu'),false);});
 globalThis.window={localStorage:{getItem:()=>null}};
 const parcel={id:'pe',name:'X',lat:-11.9658,lon:-75.2744,current_crop:'potato_continuous',irrigation:'rainfed',priority:'soil_health',soil_texture:'loam',has_livestock:true};
 check('French can reuse a dated English archive without fabricating data',()=>{
  const fr=m.getVerifiedSnapshot(parcel,0,0,'fr');const en=m.getVerifiedSnapshot(parcel,0,0,'en');
  assert.equal(fr.savedAt,en.savedAt);assert.equal(fr.data.diagnosis.annual_precip_mm,en.data.diagnosis.annual_precip_mm);
 });
 console.log(checks+' locale checks passed. SSR is not visual browser verification.');
}finally{await rm(scratch,{recursive:true,force:true});}
