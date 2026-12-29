"""Offline validation of the additive media-review schema."""
import os
os.environ.setdefault('DATABASE_URL','postgresql://localhost/twoshot_offline_only')
import pytest
from pydantic import ValidationError
from backend.media_review import Mark

legacy=dict(id='148239ee-087f-4ac6-a253-32f89574fc09',kind='text',points=[dict(x=.1,y=.2)],color='#ff0044',width=.005,text='hello')
def test_legacy_and_new_text_round_trip():
    old=Mark.model_validate(legacy)
    assert old.rotation is None and old.font_size is None
    box={**legacy,'points':[dict(x=.1,y=.2),dict(x=.5,y=.4)],'rotation':-90,'font_size':.025,'text':'سلام\nHello'}
    assert Mark.model_validate(Mark.model_validate(box).model_dump()).model_dump()['rotation']==-90
@pytest.mark.parametrize('patch',[{'rotation':181},{'rotation':float('nan')},{'font_size':0},{'font_size':.31},{'points':[dict(x=.1,y=.2),dict(x=.1,y=.3)]},{'points':[dict(x=-.1,y=.2)]},{'kind':'pen','font_size':.03,'points':[dict(x=.1,y=.2),dict(x=.2,y=.3)]}])
def test_invalid_shape(patch):
    with pytest.raises(ValidationError):Mark.model_validate({**legacy,**patch})
