"""Download the optional decoder on the setup PC. Extract only four verified assets."""
import base64
import hashlib
import io
import json
from pathlib import Path
import tarfile
import urllib.request

HERE = Path(__file__).resolve().parent


def download(names):
    package = json.loads((HERE/'decoder.json').read_text(encoding='utf-8'))
    url = 'https://registry.npmjs.org/libav-wasm/-/libav-wasm-0.8.22.tgz'
    with urllib.request.urlopen(url, timeout=45) as response:
        data = response.read(16 * 1024 * 1024)
    digest = base64.b64encode(hashlib.sha512(data).digest()).decode('ascii')
    if 'sha512-' + digest != package['integrity']:
        raise ValueError('A libav-wasm csomag ellenőrzése sikertelen.')
    helper = (HERE/'message-id.js').read_bytes().replace(b'\r\n', b'\n')
    files = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        for name in names:
            member = archive.getmember('package/build/' + name)
            if not member.isfile():
                raise ValueError('Érvénytelen dekóderfájl.')
            body = archive.extractfile(member).read()
            if name.endswith('.js'):
                body = helper + b'\n' + body.replace(b'\r\n', b'\n').replace(
                    b'globalThis.crypto.randomUUID()', b'filmoraMessageId()')
            if hashlib.sha256(body).hexdigest() != package['sha256'][name]:
                raise ValueError('A dekóderfájl eltér a tesztelt verziótól: ' + name)
            files['server/avi-0822-' + name] = body
    return files
