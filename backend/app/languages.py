"""Offline presentation translation shared with the web UI. Numbers and technical identifiers stay intact."""
from __future__ import annotations
import json,re
from functools import lru_cache
from pathlib import Path
from typing import Literal

Language = Literal['es','en','pt','fr','hi','sw','qu']
ROOT=Path(__file__).parent/'data'/'locales'
LANGUAGES={row['code']:row for row in json.loads((ROOT/'languages.json').read_text())}
MONTH_NAMES=json.loads((ROOT/'months.json').read_text())
_SKIP={'id','current_crop','irrigation','priority','soil_texture','status','source','data_source','terrain_source','model','models','scenario','alert_level','erosion_risk','water_demand_level','date','latest_ndvi_date','period','baseline_period','sampled_years','captured_at','persisted_at','endpoint','protocol','country_code','vegetation_status','key','name_code','sequence_roles'}


def normalize_language(value):
    code=str(value or '').lower().split('-')[0]
    return code if code in LANGUAGES else 'en'


@lru_cache(maxsize=7)
def catalog(language):
    path=ROOT/f'{language}.json'
    return json.loads(path.read_text()).get('translations',{}) if path.exists() else {}


@lru_cache(maxsize=7)
def patterns(language):
    result=[]
    for source,target in catalog(language).items():
        tokens=re.findall(r'\{\{\d+\}\}',source)
        literal=re.sub(r'\{\{\d+\}\}','',source)
        if not tokens or len(literal.strip())<5:continue
        parts=re.split(r'(\{\{\d+\}\})',source)
        regex='^'+''.join('(.*?)' if p in tokens else re.escape(p) for p in parts)+'$'
        result.append((len(literal),re.compile(regex,re.S),tokens,target))
    return sorted(result,key=lambda row:row[0],reverse=True)


def translate_text(text,language,depth=0):
    if not isinstance(text,str) or language in {'en','es'} or not text:return text
    translations=catalog(language)
    if text in translations:return translations[text]
    # Translate month ranges as calendar labels rather than prose (May is not a verb).
    names=MONTH_NAMES['en']['full']+MONTH_NAMES['en']['short']
    month_pattern=r'\b('+'|'.join(sorted(set(names),key=len,reverse=True))+r')\b'
    remainder=re.sub(month_pattern,'',text)
    if re.search(month_pattern,text) and re.fullmatch(r'[\s,–—-]*(?:(?:to|and)[\s,–—-]*)*',remainder):
        result=text
        for kind in ('full','short'):
            for source,target in zip(MONTH_NAMES['en'][kind],MONTH_NAMES[language][kind]):
                result=re.sub(r'\b'+source+r'\b',lambda _:target,result)
        return re.sub(r'\bto\b',MONTH_NAMES[language]['rangeWord'],result)
    for _,regex,tokens,target in patterns(language):
        match=regex.fullmatch(text)
        if match:
            for token,value in zip(tokens,match.groups()):
                replacement=translate_text(value,language,depth+1) if depth<2 else value
                target=target.replace(token,replacement)
            return target
    # Preserve data not recognized as a presentation message.
    return text


def translate_payload(value,language,key=''):
    if key in _SKIP or language in {'en','es'}:return value
    if isinstance(value,str):return translate_text(value,language)
    if isinstance(value,list):return [translate_payload(v,language,key) for v in value]
    if isinstance(value,dict) and all(k in value for k in ('id','lat','lon','current_crop','name')):return value
    if isinstance(value,dict):return {k:translate_payload(v,language,k) for k,v in value.items()}
    return value


def translate_model(model,language):
    if language not in {'en','es'}:
        return type(model).model_validate(translate_payload(model.model_dump(mode='json'),language))
    return model


def render_text(template, values, language):
    result=catalog(language).get(template,template) if language not in {'en','es'} else template
    for i,value in enumerate(values):
        result=result.replace('{{'+str(i)+'}}',str(value))
    return result



def choose_text(language,es,en):
    return es if language=='es' else translate_text(en,language)
