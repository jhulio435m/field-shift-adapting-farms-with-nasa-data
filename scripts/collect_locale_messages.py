"""Build a translation seed from UI text and server presentation templates, never user data."""
import ast,json,re
from pathlib import Path

ui_messages=set(json.loads(Path('/tmp/yacha-ui-messages.json').read_text()))
messages=set(ui_messages)
for name in ['localization.py','seasonal_planning.py','kusi_llm.py','onboarding.py','crop_reference.py','messaging.py']:
    tree=ast.parse((Path('backend/app')/name).read_text())
    for node in ast.walk(tree):
        if isinstance(node,ast.JoinedStr):
            chunks=[]; i=0
            for bit in node.values:
                if isinstance(bit,ast.Constant): chunks.append(str(bit.value))
                elif isinstance(bit,ast.FormattedValue): chunks.append('{{'+str(i)+'}}');i+=1
            value=''.join(chunks)
        elif isinstance(node,ast.Constant) and isinstance(node.value,str): value=node.value
        else: continue
        if 2 < len(value) < 1000 and re.search('[A-Za-z]{3}',value) and not any(x in value for x in ['SELECT ','INSERT ','CREATE ','DELETE ','UPDATE ','https://','http://','<evidence>','You are ','Eres ',r'\.']):
            # Spanish keys are harmless identity fallbacks but do not translate instructions or code.
            if any(x in value for x in ['contesta','Contesta','SSP','NEX-GDDP','Máximo 90','Maximum 90','Answer the','Reply in','Return (']):continue
            messages.add(value)
for country in json.loads(Path('backend/app/data/countries.json').read_text()):messages.add(country['en'])
messages.update(['Portuguese','French','Quechua','Hindi','Swahili','Language','About translations','Machine-assisted translations. Agricultural terms need local review.','Quechua is experimental; the regional variety and agricultural vocabulary need review by speakers.','Speech is not available for this language on this device. The text remains available.'])
messages.update(['Retrying NASA NEX-GDDP-CMIP6 extraction','Extracting NASA NEX-GDDP-CMIP6 (about 3 minutes on first use)'])
# Whitespace-only messages and technical IDs do not need translation.
messages={m for m in messages if m.strip() and (m in ui_messages or not re.fullmatch(r'[a-z0-9_.:/-]+',m))}
Path('/tmp/yacha-translation-seed.json').write_text(json.dumps(sorted(messages),ensure_ascii=False,indent=2))
print(len(messages),'messages;',sum(map(len,messages)),'characters')
