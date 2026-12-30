"""Import data only. Never extract, load or run code from the BlackBox archive."""
import hashlib
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1] / 'app/data/releases'
HOSTS = {
    'vikingfile.com': ('VikingFile', 'vikingfile', r'/f/[\w-]+/?'),
    'filekeeper.net': ('FileKeeper', 'browser', r'/[a-zA-Z0-9]{12}/?'),
    'akirabox.com': ('AkiraBox', 'akirabox', r'/[\w-]+/file/?'),
    'akirabox.to': ('AkiraBox', 'akirabox', r'/[\w-]+/file/?'),
    'archive.org': ('Archive.org', 'direct', r'/download/[^/]+/.+'),
}
for alias in ('vik1ngfile.site', 'vik1ngf1le.online'):
    HOSTS[alias] = HOSTS['vikingfile.com']


def normalize(row, title):
    url = row.get('browserUrl') or row.get('url')
    if not isinstance(url, str) or len(url) > 1500 or re.search(r'[\x00-\x20\\]', url):
        return
    try:
        parsed = urlsplit(url)
    except ValueError:
        return
    host = parsed.netloc.lower().removeprefix('www.')
    if parsed.scheme != 'https' or parsed.query or host not in HOSTS:
        return
    provider, flow, pattern = HOSTS[host]
    if not re.fullmatch(pattern, parsed.path, re.ASCII):
        return
    path = unquote(parsed.path)
    if re.search(r'[\x00-\x1f\\]|(?:^|/)\.\.(?:/|$)', path):
        return
    fmt = str(row.get('format')).lower()
    if fmt not in ('binary', 'pkg', 'exfat', 'ffpfsc', 'ffpfs', 'ffpkg', '7z', 'zip', 'rar'):
        return
    if row.get('titleId', title) != title or row.get('platform', 'ps5') != 'ps5':
        return
    if row.get('category', 'game') != 'game' or row.get('unavailableReason') or row.get('parts'):
        return
    filename = row.get('filename', '')
    label = row.get('label') or 'Base'
    if not isinstance(filename, str) or not isinstance(label, str) or len(label) > 150:
        return
    if not re.fullmatch(r'[^/\\:\x00-\x1f]{1,190}', filename) or filename.startswith('.'):
        return
    info = ' '.join((filename, label, path, unquote(parsed.fragment)))
    if re.search(r'\b(?:dlcs?|update|patch|fix|part\s*\d+|volume\s*\d+)\b|\.\d{3}$', info, re.I):
        return
    if any(t != title for t in re.findall(r'(?:PPSA|CUSA)\d{5}', info.upper())):
        return
    version = str(row.get('version') or '').lower().removeprefix('v')
    if not re.fullmatch(r'\d{1,3}(?:\.\d{1,4}){1,3}', version):
        return
    size = row.get('sizeBytes')
    if type(size) is not int or not 0 < size < 2**50:
        return
    clean = 'https://' + host + parsed.path
    if flow != 'direct':
        clean = clean.rstrip('/')
    if flow == 'direct' and not path.lower().endswith('.' + fmt):
        return
    rid = 'bb' + hashlib.sha256((title + clean).encode()).hexdigest()[:16]
    item = dict(id=rid, titleId=title, platform='ps5', source='blackbox-extra', record=rid,
                category='game', filename=filename, label=label, version=version, sizeBytes=size,
                format=fmt, provider=provider, flow=flow, url=clean, requiresBrowser=flow != 'direct')
    if flow != 'direct':
        item['browserUrl'] = clean
    if row.get('archivePassword'):
        return
    return item


def generate(archive, root=ROOT):
    groups = defaultdict(list)
    paths = {p.stem for p in root.glob('PPSA*.json') if re.fullmatch('PPSA[0-9]{5}', p.stem)}
    with zipfile.ZipFile(archive) as z:
        budget = 100 * 1024**2
        for member in z.infolist():
            name = member.filename.partition('/')[2]
            native = re.fullmatch(r'native/data/releases/(PPSA\d{5})\.json', name)
            if not native and name not in ('catalog/catalogue-v2.json', 'catalog/catalog.json', 'catalog/releases.json'):
                continue
            budget -= member.file_size
            if budget < 0 or member.file_size > 32 * 1024**2:
                raise ValueError('BlackBox snapshot too large')
            obj = json.loads(z.read(member))
            for row in obj if isinstance(obj, list) else obj['releases']:
                title = native[1] if native else row.get('titleId')
                if title in paths:
                    item = normalize(row, title)
                    if item:
                        groups[title].append(item)
        print('BlackBox revision', z.comment.decode('ascii', 'ignore')[:40])
    if not groups:
        raise ValueError('No compatible BlackBox records')
    totals = Counter()
    for stale in root.glob('bb-PPSA[0-9][0-9][0-9][0-9][0-9].json'):
        stale.unlink()
    for title, rows in sorted(groups.items()):
        base = json.loads((root / (title + '.json')).read_text())
        def key(url):
            return re.sub(r'^https?://(?:www\.)?', '', url.split('#')[0]).rstrip('/')
        seen = {key(v.get(field) or '') for v in base for field in ('url', 'browserUrl')}
        extra = []
        for item in rows:
            k = key(item['url'])
            if k in seen or not any(
                v.get('titleId', title) == title and
                str(v.get('version')).lower().removeprefix('v') == item['version']
                for v in base
            ):
                continue
            seen.add(k)
            extra.append(item)
            totals[item['provider']] += 1
        if extra:
            data = json.dumps(extra, separators=(',', ':'))
            if len(data) > 90000:
                raise ValueError('Oversized BB group ' + title)
            (root / ('bb-' + title + '.json')).write_text(data)
    print('Additional BB candidates:', dict(totals))


if __name__ == '__main__':
    generate(sys.argv[1])
