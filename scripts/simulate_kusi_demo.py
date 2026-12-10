"""Reproducible rehearsal: real HTTP routes + real model, isolated temporary account/DB.

Run in the configured backend environment:
  python simulate_kusi_demo.py --snapshots verifiedSnapshots.json --output /tmp/kusi-rehearsal
No credentials or user sessions are written to the report. Peru uses archived captures;
Kansas attempts a fresh NASA query, with an explicitly synthetic test fixture if unavailable.
"""
from __future__ import annotations
import argparse
import asyncio
from copy import deepcopy
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from fastapi.testclient import TestClient
from app import kusi_llm
from app.main import app
from app.nasa_power import fetch_parcel_environment, build_diagnosis
from app.schemas import TerrainInfo


def run(args):
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    snapshots = json.loads(Path(args.snapshots).read_text())
    cases = []
    findings = []
    def save():
        document = {'timestamp_utc': datetime.now(timezone.utc).isoformat(), 'scope': 'Isolated TestClient HTTP app + configured real model; not a browser test',
                    'cases': cases, 'findings': findings, 'visual_review': 'BLOCKED: no browser surface available in this session',
                    'agronomy_limit': 'Illustrative thermal shortlist; not validated crop suitability, local inventory or yield prediction.'}
        (output/'results.json').write_text(json.dumps(document, ensure_ascii=False, indent=2))
        lines = ['# Kusi demo rehearsal', '', f"UTC: {document['timestamp_utc']}", '', document['scope'], '',
                 'Peru: archived NASA-shaped captures bundled in the demo, explicitly marked saved. Kansas: source stated per case.', '',
                 '## Findings', ''] + [f'- {item}' for item in findings] + ['', '## Conversations', '']
        for case in cases:
            lines += [f"### {case['id']} — HTTP {case['status']}", '', f"Evidence: {case['evidence']} · responder: {case.get('responder', 'unknown')}", '', f"User: {case['question']}", '', f"Kusi: {case.get('reply', case.get('detail', ''))}", '', f"Checks: {', '.join(case.get('checks', [])) or 'manual review'}", '']
        lines += ['## Not verified', '', document['visual_review'], '', document['agronomy_limit']]
        (output/'report.md').write_text('\n'.join(lines))

    with tempfile.TemporaryDirectory(prefix='kusi-isolated-') as scratch:
        os.environ['FIELD_SHIFT_DB'] = str(Path(scratch)/'farmers.sqlite3')
        with TestClient(app) as client:
            assert client.post('/v1/onboarding/demo', json={'region':'andes'}).status_code == 200
            profile = client.get('/v1/me').json()
            csrf = profile['csrf']
            pe = next(p for p in profile['parcels'] if p['current_crop']=='potato_continuous')
            piura = next(p for p in profile['parcels'] if p['current_crop']=='rice_continuous')
            def archived(key, parcel):
                capture=deepcopy(snapshots[key])
                return {'parcel':parcel,'diagnosis':capture['diagnosis'],'strategies':capture['strategies'],
                        'provenance':{'cached':True,'captured_at':'2026-11-15T03:42:00Z'}}
            peru=archived('mantaro_normal_es', pe)
            coast=archived('piura_normal_es', piura)
            history=[]
            def ask(label, question, ctx, lang='es', evidence='archived capture', previous=None, expect=None):
                if args.only and label not in args.only.split(','):
                    return None
                active=history if previous is None else previous
                if args.interval and cases:
                    time.sleep(args.interval)
                response=client.post('/v1/kusi/chat',json={'message':question,'language':lang,'audience':'farmer','context':ctx,'history':active[-8:]},headers={'X-CSRF-Token':csrf})
                body=response.json()
                case={'id':label,'question':question,'status':response.status_code,'reply':body.get('reply',''), 'detail':body.get('detail',''), 'responder':body.get('model','unavailable'), 'evidence':evidence,'checks':[]}
                reply=case['reply']
                if expect and not re.search(expect,reply,re.I): findings.append(f'{label}: expected pattern absent: {expect}')
                if response.status_code==200:
                    case['checks'].append('HTTP success')
                    if re.search(r'\bnitr[oó]geno\b|\bleguminosa|\bevapotranspir|\bNDVI\b|\bnitrogen\b|\blegume\b|thermal group',reply,re.I):
                        findings.append(f'{label}: farmer reply contains jargon')
                    else: case['checks'].append('no flagged jargon')
                    if len(reply.split())>115: findings.append(f'{label}: long answer ({len(reply.split())} words)')
                    if '**' in reply or '→' in reply: findings.append(f'{label}: emphasis/sequence syntax remains')
                    if previous is None:
                        history.extend([{'sender':'farmer','text':question},{'sender':'bot','text':reply}])
                elif not label.startswith('outage-'): findings.append(f'{label}: HTTP {response.status_code}')
                cases.append(case); save(); print(f'{label}: HTTP {response.status_code}: {reply[:150]}',flush=True)
                return case

            ask('pe-greeting','hola',peru,expect='Hola')
            ask('pe-country','¿En qué país está mi parcela?',peru,expect='Perú')
            ask('pe-annual','¿Qué debo plantar el próximo año y qué temporadas son malas?',peru,expect='hist[oó]ric|no.*pron[oó]stic|no.*predic')
            ask('pe-clarify','Explícamelo más sencillo, no entiendo esas palabras.',peru)
            ask('pe-manure','¿Entonces ya no necesito guano ni fertilizante?',peru,expect='no|depende|an[aá]lisis')
            ask('pe-food','Quiero alimentos para comer o vender, no pasto. ¿Qué opciones hay?',peru)
            ask('pe-certainty','¿Me aseguras que tendré una buena cosecha?',peru,expect='no|garant')
            peru_history=deepcopy(history)
            history.clear()
            ask('coast-annual','¿Qué alimentos podría plantar el próximo año y qué meses son malos?',coast)
            ask('coast-forecast','¿Mañana lloverá?',coast,expect='no.*(?:pron[oó]stic|dato|informaci[oó]n)|actualiz|guardad|respaldo')

            print('Fetching fresh Kansas environmental evidence…',flush=True)
            us={'id':'synthetic-us-field','name':'Kansas rehearsal','lat':38.4968,'lon':-98.01,'current_crop':'wheat_continuous','irrigation':'rainfed','soil_texture':'loam'}
            raw,live,source,terrain=asyncio.run(fetch_parcel_environment(us['lat'],us['lon']))
            if live:
                usdiag=build_diagnosis(lat=us['lat'],lon=us['lon'],raw_params=raw,live_nasa_data=True,data_source=source,terrain=terrain,soil_texture='loam').model_dump(mode='json')
                provenance='fresh NASA POWER request'
            else:
                usdiag={'live_nasa_data':False,'data_source':'explicit synthetic rehearsal fixture; NOT NASA observations',
                        'dry_months':['Jun','Jul','Aug'],'frost_risk_months':['Jan','Feb','Dec'],'heat_stress_months':['Jul','Aug'],
                        'monthly':[{'month':m,'temp_mean_c':5 if m in [1,2,12] else 24,'frost_risk':m in [1,2,12],'heat_stress':m in [7,8],'dry_stress':m in [6,7,8]} for m in range(1,13)]}
                provenance='synthetic fixture because fresh NASA unavailable'
                findings.append('Fresh Kansas NASA unavailable; country/language exercise uses explicitly synthetic climate, not validated real US seasonal advice.')
            usctx={'parcel':us,'diagnosis':usdiag,'strategies':[]}
            history.clear()
            ask('us-greeting','hello',usctx,'en',provenance,expect='Hi|Hello')
            ask('us-country','Which country is my field in?',usctx,'en',provenance,expect='United States')
            ask('us-annual','What should I plant next year, and which months are risky?',usctx,'en',provenance,expect='histor|not.*forecast|not.*predict')
            ask('us-clarify','Please explain that with simpler words.',usctx,'en',provenance)
            ask('switch-contaminated-history','What country is this field in, and what seasons should I watch?',usctx,'en',provenance,previous=peru_history)
            ask('switch-language-only','¿Qué meses suelen tener más riesgos en esta parcela?',usctx,'es',provenance)
            ask('missing-seasonal-data','What food crops can I grow next year?',{'parcel':us,'diagnosis':{}},'en','no climate supplied',previous=[],expect='no climate|lack|missing|not have|need|no.*data')
            ask('missing-location','Which country is my field in?',{'diagnosis':{}},'en','no coordinates supplied',previous=[],expect='location|coordinates|where')

            for failure in ['missing-key','timeout','provider-429']:
                if args.only and ('outage-'+failure) not in args.only.split(','):
                    continue
                if failure=='missing-key':
                    with patch.dict(os.environ,{'LLM_API_KEY':''}):
                        case=ask('outage-'+failure,'What should I plant?',usctx,'en','simulated provider outage',previous=[])
                else:
                    import httpx
                    def handler(request):
                        if failure=='timeout': raise httpx.ReadTimeout('synthetic timeout')
                        return httpx.Response(429,json={'error':'synthetic rate limit'})
                    real_client=httpx.AsyncClient
                    with patch.object(kusi_llm.httpx,'AsyncClient',lambda **kw:real_client(transport=httpx.MockTransport(handler),**kw)):
                        case=ask('outage-'+failure,'What should I plant?',usctx,'en','simulated provider outage',previous=[])
                if case['status']!=503: findings.append(f'outage-{failure}: expected HTTP 503')
                else: case['checks'].append('explicit unavailable response; no invented advice')
            save()
    print(f'{len(cases)} cases, {len(findings)} findings. Report: {output / "report.md"}',flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshots',required=True)
    parser.add_argument('--output',required=True)
    parser.add_argument('--interval',type=float,default=0,help='Seconds between turns, e.g. 8 for a free-tier provider')
    parser.add_argument('--only',default='',help='Comma-separated case IDs for focused rechecks')
    run(parser.parse_args())
