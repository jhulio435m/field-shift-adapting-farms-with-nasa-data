/** Run with node scripts/verify-kusi-demo.mjs from frontend/. No browser or provider required. */
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const scratch = await mkdtemp(join(tmpdir(), 'kusi-demo-'));
let passed = 0;
function check(label, callback) { callback(); passed++; console.log(`PASS ${label}`); }
try {
  const output = join(scratch, 'kusi.mjs');
  await build({ stdin: { contents: "export { buildBotReply } from './src/components/KusiSimulator'; export { ConversationScope } from './src/lib/conversationScope'; export { getVerifiedSnapshot } from './src/contingencySnapshots';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: output, logLevel: 'silent' });
  const { buildBotReply, ConversationScope, getVerifiedSnapshot } = await import(pathToFileURL(output).href);
  const field = { id:'pe', name:'Test field', lat:-12, lon:-75 };
  const diagnosis = { live_nasa_data:false, dry_months:['Jun','Jul'], frost_risk_months:['Jul'], heat_stress_months:[], avg_soil_moisture_root:0.3 };
  const reply = (lang, question, diag=diagnosis, country=null) => buildBotReply(lang, 'farmer', question, diag, [], field, 0, 0, country);
  check('offline greeting does not invent advice', () => assert.match(reply('es','hola'), /¡Hola!/));
  check('offline clarification avoids jargon', () => assert.doesNotMatch(reply('es','que?'), /nitrógeno|braquiaria|crotalaria/i));
  check('offline annual planning names historical months', () => assert.match(reply('es','¿Qué planto el próximo año?'), /Jun, Jul.*no predice.*No pude consultar/s));
  check('offline English planning names historical months', () => assert.match(reply('en','What should I plant next year?'), /Jun, Jul.*does not predict.*could not reach/s));
  check('offline crop list is not fabricated', () => assert.match(reply('en','What crops grow here?'), /do not have a verified inventory/));
  check('offline country uses loaded country metadata', () => assert.match(reply('en','Which country is my field in?',null,'United States of America'), /United States/));
  check('no climate does not fabricate advice', () => assert.match(reply('en','What should I plant?',null), /run the NASA diagnosis/i));
  globalThis.window = { localStorage: { getItem: () => null } };
  const peru = { id:'saved-pe', name:'Peru archive test', lat:-11.9658, lon:-75.2744, current_crop:'potato_continuous', irrigation:'rainfed', priority:'soil_health', soil_texture:'loam', has_livestock:true };
  check('NASA failure can recover an explicitly archived Peru capture', () => {
    const capture = getVerifiedSnapshot(peru,0,0,'es');
    assert.equal(capture.origin,'verified_demo_capture');
    assert.ok(capture.savedAt);
    assert.equal(capture.data.diagnosis.monthly.length,12);
  });
  check('NASA failure in an uncached US field does not reuse Peru', () => assert.equal(getVerifiedSnapshot({...peru,lat:38.5,lon:-98,current_crop:'wheat_continuous'},0,0,'en'),null));
  check('an unrecorded scenario does not invent climate data', () => assert.equal(getVerifiedSnapshot(peru,-40,4,'es'),null));
  const scope = new ConversationScope();
  scope.update('peru:es:normal'); const peruTurn = scope.capture();
  scope.update('usa:en:normal');
  check('late Peru reply is discarded after switching field', () => assert.equal(scope.isCurrent(peruTurn),false));
  const usa = scope.capture(); scope.update('usa:es:normal');
  check('late English reply is discarded after language switch', () => assert.equal(scope.isCurrent(usa),false));
  const scenario = scope.capture(); scope.update('usa:es:drought');
  check('late baseline reply is discarded after scenario switch', () => assert.equal(scope.isCurrent(scenario),false));
  const beforeReturn = scope.capture(); scope.update('peru:es:normal'); scope.update('usa:es:drought');
  check('switching away and back still discards old reply', () => assert.equal(scope.isCurrent(beforeReturn),false));
  const pending = scope.capture(); scope.invalidate();
  check('unmount invalidates pending voice and text replies', () => assert.equal(scope.isCurrent(pending),false));
  console.log(`${passed} checks passed; visual desktop/mobile checks require a browser.`);
} finally { await rm(scratch,{ recursive:true, force:true }); }
