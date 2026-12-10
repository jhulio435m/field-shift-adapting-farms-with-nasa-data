"""Extract reference crop periods from the downloaded FAO source; stdlib only."""
from html.parser import HTMLParser
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/agronomy'
URL = 'https://www.fao.org/4/s2022e/s2022e07.htm'

class Tables(HTMLParser):
    def __init__(self):
        super().__init__(); self.tables=[]; self.rows=[]; self.row=[]; self.cell=None
    def handle_starttag(self, tag, attrs):
        if tag=='table': self.rows=[]
        if tag=='tr': self.row=[]
        if tag in ('td','th'): self.cell=''
    def handle_data(self, data):
        if self.cell is not None: self.cell += data
    def handle_endtag(self, tag):
        if tag in ('td','th') and self.cell is not None:
            self.row.append(' '.join(self.cell.split())); self.cell=None
        if tag=='tr': self.rows.append(self.row)
        if tag=='table': self.tables.append(self.rows)

parser=Tables()
parser.feed((OUT/'sources/fao-crop-water-needs.html').read_text(errors='replace'))
periods=next(t for t in parser.tables if t and t[0]==['Crop','Total growing period (days)','Crop','Total growing period (days)'])
stages=next(t for t in parser.tables if t and len(t[0])==6 and t[0][1]=='Total' and 'Initial stage' in t[0])
records=[]
perennials={'Alfalfa','Banana','Citrus','Sugarcane'}
for row in periods[1:]:
    for index in (0,2):
        if len(row)<=index+1: continue
        name,period=row[index:index+2]
        if not name: continue
        limits=[int(v) for v in period.split('-')]
        records.append(dict(crop=name, period_days_min=limits[0],period_days_max=limits[-1],
            period_basis='sowing_or_transplanting_to_last_harvest',
            lifetime_days=None, automatic_death=False, automatic_harvest=False,
            perennial_or_regrowth_caution=name in perennials,
            source=URL,source_table=6,scope='global_indicative',region=None,cultivar=None,local_validation_required=True))
stage_records=[]; crop=None
for row in stages[1:]:
    if len(row)==6: crop=row[0];values=row[1:]
    elif len(row)==5: values=row
    else: continue
    try: total,initial,development,mid,late=map(int,values)
    except ValueError: continue
    assert initial+development+mid+late==total,(crop,values)
    stage_records.append(dict(crop=crop,total_days=total,initial_days=initial,development_days=development,mid_season_days=mid,late_season_days=late,source=URL,source_table=7))
# Supplemental cultivar-specific fact verified on the official INIA publication.
records.append(dict(crop='Quinoa — Salcedo INIA',period_days_min=150,period_days_max=150,
    period_basis='vegetative_period_reported_by_INIA',cultivar='Salcedo INIA',scope='regional_cultivar',region='Peru',
    lifetime_days=None,automatic_death=False,automatic_harvest=False,
    perennial_or_regrowth_caution=False,local_validation_required=True,
    source='https://inia.gob.pe/wp-content/uploads/investigacion/programa/sistProductivo/variedad/quinua/Quinua-Salcedo.pdf',
    source_table=None,source_capture='Official publication text verified online; PDF download failed certificate validation.'))
output=dict(geographic_scope='global',default_region=None,selection_policy='Match species, cultivar and applicable region; global indicative ranges are fallback references, never locally calibrated predictions.',description='Indicative crop periods, not plant lifespan or confirmed harvest dates.',sources=[dict(url=URL,downloaded='2026-11-15',snapshot='sources/fao-crop-water-needs.html')],crops=records,stage_profiles=stage_records)
(OUT/'crop-lifecycles.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n')
print(f'{len(records)} crop/group records, {len(stage_records)} stage profiles; all stage sums validated')
