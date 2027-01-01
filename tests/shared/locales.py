"""Offline checks for all three clients. No SDK, browser, or media server needed."""
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from common import translations


def placeholders(value):
    return sorted(re.findall(r'\{[0-9]+\}', value))


def unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('Duplicate translation key')
    return result


languages = json.loads(translations())
source = languages['hu']
assert 'en' in languages
for code, messages in languages.items():
    raw = (ROOT / 'locales' / (code + '.json')).read_text(encoding='utf-8')
    assert json.loads(raw, object_pairs_hook=unique) == messages
    assert re.fullmatch('[a-z]{2,3}(-[A-Z]{2})?', code), code
    assert source.keys() == messages.keys(), (code, source.keys() ^ messages.keys())
    for key, value in messages.items():
        assert isinstance(value, str) and value.strip(), (code, key)
        assert placeholders(value) == placeholders(source[key]), (code, key, value)
        assert not re.search(r'[{}]', re.sub(r'\{\d+\}', '', value)), (code, key)
    print(code, len(messages), 'messages OK')

for file in (ROOT / 'apps').glob('*/*'):
    if file.suffix not in {'.js', '.html', '.cs', '.xaml'}:
        continue
    body = file.read_text(encoding='utf-8')
    keys = re.findall(r'''(?:[Uu]i\.[Tt]ext\(|data-i18n[-a-z]*=|DynamicResource lang\.)["']?([\w.]+)(?=["'}])''', body)
    # A key that ends with a dot is a prefix, such as 'theme.' + name.
    missing = {k for k in keys if k not in source and not (k.endswith('.') and any(x.startswith(k) for x in source))}
    assert not missing, (file, missing)
for unit in ('movie', 'show', 'title', 'part', 'episode', 'item', 'track', 'chapter', 'album', 'book', 'list', 'result'):
    for form in ('one', 'other'):
        assert f'count.{unit}.{form}' in source
print('Shared UI keys and placeholders OK')
