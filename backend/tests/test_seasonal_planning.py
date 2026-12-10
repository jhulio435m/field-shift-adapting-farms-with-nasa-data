from app.seasonal_planning import seasonal_planning_reply


def evidence():
    return {'parcel':{'lat':38.5,'lon':-98},'diagnosis':{'monthly':[
        {'month':m,'temp_mean_c':24,'frost_risk':m in [1,2,3,4,5,10,11,12],'dry_stress':m in [1,2,3,11,12],'heat_stress':m in [4,5,6,7,8,9,10]} for m in range(1,13)
    ]}}


def test_annual_planning_has_no_unfounded_last_frost_date():
    reply=seasonal_planning_reply('What should I plant next year?',evidence(),'en')
    assert 'maize' in reply
    assert 'January to May' in reply
    assert 'not guaranteed' in reply
    assert 'late May' not in reply
    assert 'best' not in reply


def test_location_and_seasons_are_both_answered():
    reply=seasonal_planning_reply('What country and seasons should I watch?',evidence(),'en')
    assert 'United States' in reply
    assert 'Historical' in reply


def test_spanish_months_are_localized_independently_of_evidence_language():
    reply=seasonal_planning_reply('¿Qué meses tienen más riesgo?',evidence(),'es')
    assert 'enero a mayo' in reply
    assert 'January' not in reply


def test_no_climate_no_plan():
    assert seasonal_planning_reply('What should I plant next year?',{},'en') is None


def test_all_year_frost_does_not_claim_farming_is_impossible():
    ctx=evidence()
    for month in ctx['diagnosis']['monthly']: month['frost_risk']=True
    reply=seasonal_planning_reply('¿Qué debo plantar el próximo año?',ctx,'es')
    assert 'no significa que no se pueda cultivar' in reply
    assert 'todo el año' in reply


def test_unrelated_question_is_left_to_model():
    assert seasonal_planning_reply('¿Necesito guano?',evidence(),'es') is None
