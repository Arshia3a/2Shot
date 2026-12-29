"""Storage for previews. Originals stay in the director's Drive."""
import logging
import math
from pathlib import Path
from time import time

import cloudinary
from cloudinary import uploader
from cloudinary.exceptions import Error as CloudinaryError
from cloudinary.utils import private_download_url
from fastapi import HTTPException
from fastapi.responses import FileResponse, RedirectResponse

from .access import require
from .settings import preview_limit

log = logging.getLogger(__name__)
formats = {
    'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png',
    'webp': 'image/webp', 'gif': 'image/gif', 'mp4': 'video/mp4', 'webm': 'video/webm',
}
suffixes = {mime: suffix for suffix, mime in formats.items() if suffix != 'jpeg'}


class LocalStore:
    def __init__(self, root):
        self.root = Path(root)

    def put(self, asset, upload):
        self.root.mkdir(parents=True, exist_ok=True)
        with (self.root / str(asset.id)).open('xb') as target:
            while chunk := upload.file.read(1024 * 1024):
                asset.size += len(chunk)
                target.write(chunk)
        require(asset.size, 'Empty upload', 422)
        asset.media_type = formats.get(Path(asset.name).suffix.lower().lstrip('.'), '')

    def remove(self, asset):
        (self.root / str(asset.id)).unlink(missing_ok=True)

    def download(self, asset, inline):
        path = self.root / str(asset.id)
        require(path.is_file(), 'Missing file', 404)
        return FileResponse(path, media_type=asset.media_type or 'application/octet-stream', filename=asset.name,
                            content_disposition_type='inline' if inline and asset.media_type else 'attachment')


class CloudStore:
    def validate_configuration(self):
        config = cloudinary.config()
        if not all((config.cloud_name, config.api_key, config.api_secret)):
            raise RuntimeError('Configure CLOUDINARY_URL in Render before deploying.')

    def put(self, asset, upload):
        require(upload.size, 'Empty upload', 422)
        require(upload.size <= preview_limit, 'Preview exceeds 8 MiB. Add the original as a Drive link.', 413)
        suffix = Path(asset.name).suffix.lower().lstrip('.')
        require(suffix in formats, 'Use JPEG, PNG, WebP, GIF, MP4 or WebM for previews.', 422)
        asset.media_type = formats[suffix]
        resource_type = asset.media_type.split('/')[0]
        allowed_formats = [fmt for fmt, mime in formats.items() if mime.startswith(resource_type + '/')]
        asset.storage = 'cloudinary'
        try:
            result = uploader.upload(upload.file, public_id=self.key(asset), resource_type=resource_type,
                                     type='authenticated', allowed_formats=allowed_formats,
                                     overwrite=False, timeout=30)
        except CloudinaryError:
            raise HTTPException(502, 'Cloudinary could not accept this preview.') from None
        actual = result.get('format', '')
        require(actual in allowed_formats, 'Unexpected preview format', 422)
        asset.media_type = formats[actual]
        asset.size = result['bytes']
        seconds=result.get('duration')
        if asset.media_type.startswith('video/') and isinstance(seconds,(float,int)) and math.isfinite(seconds) and 0<seconds<=86400:
            asset.duration_ms=round(seconds*1000)

    @staticmethod
    def key(asset):
        return '2shot/' + str(asset.id)

    def remove(self, asset):
        if asset.storage == 'cloudinary':
            try:
                uploader.destroy(self.key(asset), type='authenticated',
                                 resource_type=asset.media_type.split('/')[0], timeout=10)
            except CloudinaryError:
                log.warning('Unconfirmed cleanup for preview %s', asset.id)

    def download(self, asset, inline):
        url = private_download_url(
            self.key(asset), suffixes[asset.media_type],
            resource_type=asset.media_type.split('/')[0], type='authenticated',
            expires_at=int(time()) + 900, attachment=not inline, secure=True,
        )
        return RedirectResponse(url, status_code=302, headers={'Cache-Control': 'no-store'})
