"""Build offline draft translation catalogs from public UI/server text only.

One-off bootstrap using Google's public translation service, not a production API dependency.
Catalogs require linguistic review, especially regional Quechua. No parcel data or credentials are sent.
Run extraction/collection scripts first. Existing translations are reused.
"""
from __future__ import annotations
import argparse,asyncio,json,re,time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import httpx

ROOT=Path(__file__).resolve().parents[1]
TARGET=ROOT/'backend/app/data/locales'
URL='https://translate.googleapis.com/translate_a/single'
PLACEHOLDER=re.compile(r'\{\{(\d+)\}\}')

def protect(text):return PLACEHOLDER.sub(lambda m:'ZXQPH'+m[1]+'QXZ',text)
def restore(text):return re.sub(r'ZXQ\s*PH\s*(\d+)\s*QXZ',lambda m:'{{'+m[1]+'}}',text,flags=re.I)

async def main(args):
    seed=json.loads(Path(args.seed).read_text())
    TARGET.mkdir(parents=True,exist_ok=True)
    semaphore=asyncio.Semaphore(1)
    async with httpx.AsyncClient(timeout=40,follow_redirects=True) as client:
        async def request(strings,lang):
            for attempt in range(3):
                try:
                    async with semaphore:
                        response=await client.get(URL,params={'client':'gtx','sl':'en','tl':lang,'dt':'t','q':(protect(strings[0]) if len(strings)==1 else json.dumps([protect(s) for s in strings],ensure_ascii=False))})
                        if response.status_code == 429:
                            print(f'{lang}: translation service rate limit; waiting 30 seconds',flush=True)
                            await asyncio.sleep(30)
                        response.raise_for_status()
                        text=''.join(segment[0] or '' for segment in response.json()[0])
                        if len(strings)==1:
                            translated=[text]
                        else:
                            start,end=text.find('['),text.rfind(']')
                            translated=json.loads(text[start:end+1])
                    if len(translated)!=len(strings) or not all(isinstance(x,str) for x in translated):raise ValueError('shape changed')
                    translated=[restore(x) for x in translated]
                    translated=[re.match(r'^\s*',source)[0]+target.strip()+re.search(r'\s*$',source)[0] for source,target in zip(strings,translated)]
                    if any(Counter(PLACEHOLDER.findall(a))!=Counter(PLACEHOLDER.findall(b)) for a,b in zip(strings,translated)):raise ValueError('placeholder changed')
                    return translated
                except (httpx.HTTPError,ValueError,TypeError,IndexError):
                    if attempt<2:await asyncio.sleep(1+attempt)
            if len(strings)>1:
                middle=len(strings)//2
                return await request(strings[:middle],lang)+await request(strings[middle:],lang)
            raise RuntimeError(f'Could not translate one message to {lang}: {strings[0][:55]!r}')
        async def language(lang):
            dest=TARGET/f'{lang}.json'
            previous=json.loads(dest.read_text()).get('translations',{}) if dest.exists() else {}
            missing=[s for s in seed if s not in previous]
            batches=[];batch=[];size=0
            for text in missing:
                if batch and size+len(text)>1800:batches.append(batch);batch=[];size=0
                batch.append(text);size+=len(text)+5
            if batch:batches.append(batch)
            for index,batch in enumerate(batches):
                translated=await request(batch,lang)
                previous.update(zip(batch,translated))
                payload={'language':lang,'review_status':'machine-assisted draft; native review pending',
                    'source':'Google public translation service; offline bootstrap only',
                    'target_variant':'Southern Quechua, Cusco-Collao (regional adaptation pending)' if lang=='qu' else lang,
                    'source_variety':'unspecified Quechua' if lang=='qu' else lang,
                    'generated_at':datetime.now(timezone.utc).isoformat(),'translations':previous}
                temporary=dest.with_suffix(".tmp")
                temporary.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n')
                temporary.replace(dest)
                print(f'{lang}: batch {index+1}/{len(batches)}, {len(previous)}/{len(seed)} messages',flush=True)
                await asyncio.sleep(1)
        results=await asyncio.gather(*(language(lang) for lang in args.languages.split(',')),return_exceptions=True)
        failures=[str(result) for result in results if isinstance(result,Exception)]
        if failures:raise RuntimeError('Catalogs preserved; retry missing messages: '+str(failures))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--seed',default='/tmp/yacha-translation-seed.json');p.add_argument('--languages',default='pt,fr,hi,sw,qu');asyncio.run(main(p.parse_args()))
