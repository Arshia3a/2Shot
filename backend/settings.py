import os
from pathlib import Path

from sqlalchemy.engine import make_url

hosted = os.getenv('STUDIO_MODE') == 'hosted'
public_host = os.getenv('STUDIO_PUBLIC_HOST') or os.getenv('RENDER_EXTERNAL_HOSTNAME')
setup_token = os.getenv('STUDIO_SETUP_TOKEN', '')
single_user = hosted and os.getenv('STUDIO_ALLOW_TEAM_ACCOUNTS') != '1'
preview_limit = 8 * 1024 * 1024
upload_limit = 25 * 1024 * 1024

if hosted and not public_host:
    raise RuntimeError('Configure the public HTTPS hostname.')
if hosted and setup_token and len(setup_token) < 32:
    raise RuntimeError('The setup token must have at least 32 characters.')


def database_url():
    url = make_url(os.environ['DATABASE_URL']).set(drivername='postgresql+psycopg')
    if hosted:
        ca = Path(os.getenv('STUDIO_DB_CA_FILE', '/etc/secrets/aiven-ca.pem'))
        if not ca.is_file():
            raise RuntimeError('Add the Aiven CA certificate as a Render secret file.')
        url = url.update_query_dict({
            'sslmode': 'verify-full', 'sslrootcert': str(ca),
            'connect_timeout': '10',
        })
    return url
