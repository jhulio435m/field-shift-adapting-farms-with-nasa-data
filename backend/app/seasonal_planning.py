"""Render historical seasonal facts without turning monthly averages into sowing dates."""
import re
from .languages import translate_text, render_text
from .crop_reference import crop_reference
from .parcel_location import parcel_location

MONTHS = {
    'es': ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'],
    'en': ['January','February','March','April','May','June','July','August','September','October','November','December'],
}


def _months(diagnosis, flag, fallback, language):
    rows = [r for r in diagnosis.get('monthly', []) if isinstance(r, dict) and flag in r]
    if not rows:
        return ', '.join(diagnosis.get(fallback) or []) or ('ninguno señalado' if language=='es' else 'none flagged')
    ids = sorted({r['month'] for r in rows if r.get(flag) and isinstance(r.get('month'),int) and 1 <= r['month'] <= 12})
    if len(ids)==12:
        return 'todo el año' if language=='es' else 'all year'
    if not ids:
        return 'ninguno señalado' if language=='es' else 'none flagged'
    groups=[]
    for month in ids:
        if groups and month == groups[-1][-1]+1:
            groups[-1].append(month)
        else:
            groups.append([month])
    names=MONTHS[language]
    return ', '.join(names[g[0]-1] if len(g)==1 else f"{names[g[0]-1]} {'a' if language=='es' else 'to'} {names[g[-1]-1]}" for g in groups)


def _seasonal_planning_reply(message, context, language='es'):
    if not re.search(r'next year|pr[oó]ximo a[nñ]o|temporad|season|qu[eé] meses|what months|which months|meses.*riesgo|année prochaine|saison|quels mois|pr[oó]ximo ano|quais meses|mwaka ujao|misimu|miezi|अगले साल|अगले वर्ष|मौसम|महीन|hamuq wata|qhipa wata|killa', message, re.I):
        return None
    diagnosis=context.get('diagnosis') or {}
    if not diagnosis.get('monthly') and not any(diagnosis.get(k) for k in ('dry_months','frost_risk_months','heat_stress_months')):
        return None
    language='en' if language=='en' else 'es'
    cached=bool((context.get('provenance') or {}).get('cached')) or diagnosis.get('live_nasa_data') is False
    prefix=('Uso datos guardados. ' if language=='es' else 'Using saved data. ') if cached else ''
    if re.search(r'pa[ií]s|country',message,re.I):
        country=parcel_location(context.get('parcel') or {},diagnosis,language).get('country')
        if country:
            prefix+=f"Tu parcela está en {country}. " if language=='es' else f"Your field is in {country}. "
    crop_text=''
    if re.search(r'plant|grow|crop|food|cultiv|siembr|alimento|semer|seme|panda|mazao|chakula|बो|फसल|उगा|tarp|mikhuy',message,re.I):
        options=crop_reference(diagnosis,language,context.get('strategies'))['options']
        foods=list(dict.fromkeys(c for o in options[:2] for c in o['food_crops']))[:3]
        if foods:
            crop_text=(f"Para explorar: {', '.join(foods)}. Son ejemplos orientativos; confirma variedad, suelo y agua. " if language=='es'
                       else f"Examples to explore: {', '.join(foods)}. Confirm variety, soil and water before choosing. ")
        else:
            crop_text=('El filtro no ofrece ejemplos con estos datos; hace falta revisar variedades locales. Eso no significa que no se pueda cultivar. ' if language=='es'
                       else 'The screening offers no examples with these data; local varieties need review. This does not mean farming is impossible. ')
    dry=_months(diagnosis,'dry_stress','dry_months',language)
    frost=_months(diagnosis,'frost_risk','frost_risk_months',language)
    heat=_months(diagnosis,'heat_stress','heat_stress_months',language)
    if language=='es':
        return f"{prefix}{crop_text}\n\nSegún el historial: poca lluvia en {dry}; posibles heladas en {frost}; calor en {heat}. Son indicadores, no eventos seguros cada día ni un pronóstico del próximo año."
    return f"{prefix}{crop_text}\n\nHistorical patterns: low rainfall in {dry}; possible frost in {frost}; heat in {heat}. These are indicators, not guaranteed daily events or a forecast for next year."


def seasonal_planning_reply(message, context, language='es'):
    if language in {'es','en'}:
        return _seasonal_planning_reply(message,context,language)
    probe=_seasonal_planning_reply(message,context,'en')
    if not probe:
        return None
    diagnosis=context.get('diagnosis') or {}
    prefix=translate_text('Using saved data.',language)+' ' if (context.get('provenance') or {}).get('cached') or diagnosis.get('live_nasa_data') is False else ''
    country=parcel_location(context.get('parcel') or {},diagnosis,language).get('country')
    if country and re.search(r'country|pa[ií]s|pays|nchi|देश|suyu',message,re.I):
        prefix+=render_text('Your field is in {{0}}. ',[country],language)
    crop_text=''
    if re.search(r'plant|grow|crop|food|cultiv|siembr|alimento|semer|seme|panda|mazao|chakula|बो|फसल|उगा|tarp|mikhuy',message,re.I):
        options=crop_reference(diagnosis,language,context.get('strategies'))['options']
        foods=list(dict.fromkeys(c for o in options[:2] for c in o['food_crops']))[:3]
        crop_text=(render_text('Examples to explore: {{0}}. Confirm variety, soil and water before choosing. ',[', '.join(foods)],language) if foods else translate_text('The screening offers no examples with these data; local varieties need review. This does not mean farming is impossible.',language))
    risks=[translate_text(_months(diagnosis,flag,key,'en'),language) for flag,key in [('dry_stress','dry_months'),('frost_risk','frost_risk_months'),('heat_stress','heat_stress_months')]]
    summary=render_text('Historical patterns: low rainfall in {{0}}; possible frost in {{1}}; heat in {{2}}. These are indicators, not guaranteed daily events or a forecast for next year.',risks,language)
    return (prefix+crop_text+'\n\n'+summary).strip()
