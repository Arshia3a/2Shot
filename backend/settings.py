import atexit
import os
import ssl
from pathlib import Path
from tempfile import TemporaryDirectory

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


def database_ca():
    pem = os.getenv('STUDIO_DB_CA_PEM')
    if not pem:
        ca = Path(os.getenv('STUDIO_DB_CA_FILE', '/etc/secrets/aiven-ca.pem'))
        if not ca.is_file():
            raise RuntimeError('Configure the Aiven CA with STUDIO_DB_CA_FILE or STUDIO_DB_CA_PEM.')
        return ca

    pem = pem.replace(r'\n', '\n').strip()
    try:
        ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT).load_verify_locations(cadata=pem)
    except (ssl.SSLError, ValueError):
        raise RuntimeError('STUDIO_DB_CA_PEM must contain the Aiven CA certificate.') from None
    directory = TemporaryDirectory(prefix='2shot-ca-')
    atexit.register(directory.cleanup)
    ca = Path(directory.name) / 'aiven-ca.pem'
    ca.write_text(pem + '\n', encoding='ascii')
    return ca


def database_url():
    url = make_url(os.environ['DATABASE_URL']).set(drivername='postgresql+psycopg')
    if hosted:
        url = url.update_query_dict({
            'sslmode': 'verify-full', 'sslrootcert': str(database_ca()),
            'connect_timeout': '10',
        })
    return url
