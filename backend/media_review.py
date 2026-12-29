"""Shared review API. Coordinates are relative to the displayed media, never the viewport."""
from typing import Literal
from uuid import UUID
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, model_validator
from .resources import DB, User
from .models import Asset, Project, Task, MediaReview, now
from .workflow import accessible, visible, get
from .access import require, management

media_reviews = APIRouter(prefix='/api/v1/media-reviews', tags=['Media annotations'])


class Point(BaseModel):
    model_config = ConfigDict(extra='forbid')
    x: float = Field(ge=0, le=1, allow_inf_nan=False)
    y: float = Field(ge=0, le=1, allow_inf_nan=False)


class Mark(BaseModel):
    model_config = ConfigDict(extra='forbid')
    id: UUID
    kind: Literal['pen', 'arrow', 'rect', 'ellipse', 'text']
    points: list[Point] = Field(min_length=1, max_length=1000)
    color: str = Field(pattern=r'^#[0-9a-fA-F]{6}$')
    width: float = Field(ge=0.0005, le=0.08, allow_inf_nan=False)
    rotation: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    font_size: float | None = Field(default=None, ge=0.005, le=0.3, allow_inf_nan=False)
    text: str = Field(default='', max_length=300)
    comment: str = Field(default='', max_length=2000)
    time_ms: int | None = Field(default=None, ge=0, le=86400000)
    frame: int | None = Field(default=None, ge=0, le=8640000)
    frame_rate: float | None = Field(default=None, ge=1, le=120, allow_inf_nan=False)

    @model_validator(mode='after')
    def valid_shape(self):
        if self.kind == 'text':
            if len(self.points) not in (1, 2) or not self.text.strip():
                raise ValueError('Text requires one anchor or two box corners and non-empty text')
            if len(self.points) == 2 and (self.points[0].x == self.points[1].x or self.points[0].y == self.points[1].y):
                raise ValueError('Text box must have positive width and height')
        elif self.font_size is not None:
            raise ValueError('Font size is only valid on text marks')
        elif self.kind == 'pen':
            if len(self.points) < 2:
                raise ValueError('Pen requires at least two points')
        elif len(self.points) != 2:
            raise ValueError('Shape requires two points')
        if (self.frame is None) != (self.frame_rate is None):
            raise ValueError('Frame and frame rate must be supplied together')
        return self


class Overlay(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: int = Field(ge=0)
    fps: float | None = Field(default=None, ge=1, le=120, allow_inf_nan=False)
    marks: list[Mark] = Field(max_length=200)


def resolve_asset(s, u, ident, write=False):
    # Lock the parent asset even when the overlay does not exist yet, ensuring
    # concurrent first saves cannot overwrite one another.
    a = s.get(Asset, ident, with_for_update=write)
    require(a is not None, 'Asset not found', 404)
    t = get(s, Task, a.task) if a.task else None
    require(accessible(s, u, t) if t else a.project in visible(s, u))
    require(a.storage != 'link' and a.media_type.startswith(('image/', 'video/')),
            'Choose an uploaded image or video preview', 422)
    if write:
        require(management(u) or (t and accessible(s, u, t)), 'Review permission required')
        project = s.get(Project, a.project, with_for_update=True)
        require(project and project.status not in ('Archived', 'Completed'), 'Project is closed', 409)
    return a


def result(asset, overlay):
    return dict(asset=str(asset.id), version=str(asset.version) if asset.version else None,
                task=str(asset.task) if asset.task else None, project=str(asset.project),
                revision=overlay.revision if overlay else 0, fps=overlay.fps if overlay else None,
                marks=overlay.marks if overlay else [], updated=overlay.updated if overlay else None)


@media_reviews.get('/{ident}')
def read(ident: UUID, s: DB, u: User):
    asset = resolve_asset(s, u, ident)
    return result(asset, s.get(MediaReview, ident))


@media_reviews.put('/{ident}')
def save(ident: UUID, data: Overlay, s: DB, u: User):
    asset = resolve_asset(s, u, ident, write=True)
    overlay = s.get(MediaReview, ident, with_for_update=True)
    require(data.revision == (overlay.revision if overlay else 0),
            'Annotations changed on another device. Reload before editing; your unsaved changes have not been overwritten.', 409)
    require(len({m.id for m in data.marks}) == len(data.marks), 'Duplicate annotation ID', 422)
    video = asset.media_type.startswith('video/')
    require(all((m.time_ms is not None) == video for m in data.marks),
            'Video marks require a timestamp; image marks must not have a timestamp', 422)
    require(video or data.fps is None, 'Frame rate is only valid for video', 422)
    require(all(m.frame is None or (video and abs(m.frame - m.time_ms * m.frame_rate / 1000) <= 1)
                for m in data.marks), 'Frame number is inconsistent with timestamp', 422)
    require(sum(len(m.points) for m in data.marks) <= 16000, 'Too many drawing points', 422)
    if not overlay:
        overlay = MediaReview(asset=ident)
    overlay.marks = [m.model_dump(mode='json') for m in data.marks]
    overlay.fps = data.fps
    overlay.revision += 1
    overlay.editor = u.employee
    overlay.updated = now()
    s.add(overlay)
    s.commit()
    s.refresh(overlay)
    return result(asset, overlay)
