"""Locale changes affect presentation, never scientific values or source/identity fields."""
import asyncio,json,re
from collections import Counter
import pytest
from app.languages import LANGUAGES,MONTH_NAMES,catalog,translate_text,translate_payload,translate_model,normalize_language
from app.schemas import KusiChatRequest
from app import kusi_llm,messaging,speech
from app.crop_reference import crop_reference
from app.seasonal_planning import seasonal_planning_reply
from app.nasa_power import build_diagnosis
from app.schemas import TerrainInfo
from app.rotation_engine import compare_rotations
from app.localization import diagnosis_en
from tests.power_fixture import synthetic_climatology

NEW=['pt','fr','hi','sw','qu']

@pytest.mark.parametrize('language',NEW)
def test_api_accepts_new_locales(language):
    assert KusiChatRequest(message='test',language=language).language==language
    assert normalize_language(language+'-XX')==language

@pytest.mark.parametrize('language',NEW)
def test_catalog_placeholder_integrity(language):
    for source,target in catalog(language).items():
        assert Counter(re.findall(r'\{\{\d+\}\}',source))==Counter(re.findall(r'\{\{\d+\}\}',target)),source

@pytest.mark.parametrize('language',NEW)
def test_catalog_translates_navigation(language):
    assert translate_text('Compare rotations',language)!='Compare rotations'
    assert translate_text('Map',language)!='Map'

@pytest.mark.parametrize('language',NEW)
def test_numeric_and_technical_identity_unchanged(language):
    original={'annual_precip_mm':640.25,'lat':-11.9658,'source':'NASA POWER','id':'user-field-9','current_crop':'maize_continuous','sequence_roles':['current','food','cover'],'month_label':'Jan'}
    out=translate_payload(original,language)
    assert {k:v for k,v in out.items() if k!='month_label'}=={k:v for k,v in original.items() if k!='month_label'}
    assert out['month_label']==MONTH_NAMES[language]['short'][0]

@pytest.mark.parametrize('language,message',[('pt','olá'),('fr','bonjour'),('hi','नमस्ते'),('sw','habari'),('qu','rimaykullayki')])
def test_greeting_is_localized_without_model_key(monkeypatch,language,message):
    monkeypatch.delenv('LLM_API_KEY',raising=False)
    reply,mode=asyncio.run(kusi_llm.chat_reply(message,{},[],language))
    assert mode=='conversation'
    assert reply and reply!="Hi! I'm YachaBot. What would you like to know about your field?"

@pytest.mark.parametrize('language',NEW)
def test_climate_values_are_preserved_in_full_diagnosis(language):
    terrain=TerrainInfo(elevation_m=3200,slope_pct=5,erosion_risk='moderate',terrain_source='test DEM',live_terrain_data=True)
    diagnosis=build_diagnosis(-12,-75,synthetic_climatology(-12),True,'NASA POWER fixture',terrain)
    diagnosis_en(diagnosis,0,0)
    before=diagnosis.model_dump()
    after=translate_model(diagnosis,language).model_dump()
    assert before['annual_precip_mm']==after['annual_precip_mm']
    assert before['annual_et_mm']==after['annual_et_mm']
    for a,b in zip(before['monthly'],after['monthly']):
        assert {k:v for k,v in a.items() if not isinstance(v,str)}=={k:v for k,v in b.items() if not isinstance(v,str)}
    assert before['data_source']==after['data_source']


def test_food_roles_do_not_depend_on_language_of_labels():
    strategies=[{'id':'soil_regenerative','name':'Terre vivante','is_current':False,'fit_score':80,
        'sequence':['Pomme de terre','Fèves','Couverture végétale'],'sequence_roles':['current','food','cover']}]
    ref=crop_reference({},'fr',strategies)
    assert ref['options'][0]['food_crops']==['Fèves']

@pytest.mark.parametrize('language',NEW)
def test_annual_summary_renders_without_unresolved_parameters(language):
    ctx={'diagnosis':{'monthly':[{'month':m,'temp_mean_c':24,'frost_risk':False,'heat_stress':m==7,'dry_stress':m in [6,7]} for m in range(1,13)]}}
    text=seasonal_planning_reply('What should I plant next year?',ctx,language)
    assert text and '{{' not in text
    assert 'Historical patterns' not in text
    assert 'Examples to explore' not in text

@pytest.mark.parametrize('language',['pt','fr','hi','sw'])
def test_speech_locale_sent_to_provider(monkeypatch,language):
    import httpx
    monkeypatch.setenv('LLM_API_KEY','test')
    seen={}
    def handler(request):
        seen['body']=request.read()
        return httpx.Response(200,json={'text':'synthetic transcript'})
    real=httpx.AsyncClient
    monkeypatch.setattr(speech.httpx,'AsyncClient',lambda **kw:real(transport=httpx.MockTransport(handler),**kw))
    assert asyncio.run(speech.transcribe(b'OggS','audio/ogg',language))=='synthetic transcript'
    assert ('\r\n'+language+'\r\n').encode() in seen['body']


def test_quechua_speech_is_explicitly_unavailable():
    with pytest.raises(speech.TranscriptionUnavailable,match='Quechua'):
        asyncio.run(speech.transcribe(b'OggS','audio/ogg','qu'))

@pytest.mark.parametrize('language',NEW)
def test_channel_language_command_preserves_location(language):
    assert messaging._guess_language('/language '+language,'en')==language


@pytest.mark.parametrize('language',NEW)
def test_farmer_field_names_are_never_translated(language):
    parcel={'id':'field-9','lat':-12,'lon':-75,'current_crop':'maize_continuous','name':'Map'}
    assert translate_payload(parcel,language)==parcel



def test_quechua_free_chat_waits_for_native_review(monkeypatch):
    monkeypatch.delenv('LLM_API_KEY',raising=False)
    reply,mode=asyncio.run(kusi_llm.chat_reply('What does annual rainfall mean?',{'diagnosis':{'annual_precip_mm':640}},[],'qu'))
    assert mode=='translation-review'
    assert 'revisión por hablantes' in reply


@pytest.mark.parametrize('language',NEW)
def test_actual_api_comparison_in_each_new_language(language):
    from unittest.mock import patch
    from fastapi.testclient import TestClient
    from app.main import app
    from tests.test_localization import fixtures
    from app.extremes import unavailable
    environment,alerts,history=fixtures()
    before_alerts=alerts.model_dump()
    before_history=history.model_dump()
    with patch('app.main.fetch_parcel_environment',return_value=environment),patch('app.main.fetch_weekly_alerts',return_value=alerts),patch('app.main.fetch_historical_correlation',return_value=history),patch('app.main.fetch_climate_extremes',return_value=unavailable()):
        response=TestClient(app).post('/v1/rotations/compare',json={'lat':-12,'lon':-75,'current_crop':'potato_continuous','language':language})
    assert response.status_code==200
    data=response.json()
    assert data['diagnosis']['data_source']=='NASA POWER test fixture'
    assert len(data['strategies'])>=3
    assert all(s['sequence_roles'] for s in data['strategies'])
    assert alerts.model_dump()==before_alerts
    assert history.model_dump()==before_history
