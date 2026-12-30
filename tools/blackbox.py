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


EXTRAS = ('dlc', 'backport', 'fix')

def normalize(row, title, *, live=False, extra=None, allow_missing=False):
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
    if extra is None and row.get('category') in EXTRAS:
        extra = row['category']
    if (not extra and row.get('category', 'game') != 'game') or row.get('unavailableReason') or row.get('parts'):
        return
    filename = row.get('filename', '')
    label = row.get('label') or 'Base'
    if not isinstance(filename, str) or not isinstance(label, str) or len(label) > 150:
        return
    if not re.fullmatch(r'[^/\\:\x00-\x1f]{1,190}', filename) or filename.startswith('.'):
        return
    info = ' '.join((filename, label, path, unquote(parsed.fragment)))
    if extra:
        if extra not in EXTRAS or flow == 'direct' or re.search(r'\b(?:part|volume)\s*\d+|[.](?:rar|zip|7z)\.\d{3}', info, re.I):
            return
    elif re.search(r'\b(?:dlcs?|update|patch|fix|part\s*\d+|volume\s*\d+)\b|\.\d{3}$', info, re.I):
        return
    if any(t != title for t in re.findall(r'(?:PPSA|CUSA)\d{5}', info.upper())):
        return
    version = str(row.get('version') or '').lower().removeprefix('v')
    if (version or (not extra and not allow_missing)) and not re.fullmatch(r'\d{1,3}(?:\.\d{1,4}){1,3}', version):
        return
    size = row.get('sizeBytes')
    if live and size is None:
        pass  # The queue probes the size. Never trust a rounded label as an exact byte count.
    elif type(size) is not int or not 0 < size < 2**50:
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
    if extra:
        item.update(bbAddon=True, category=extra, format='binary', filename=title+'-'+extra+'-'+rid+'.binary')
    if row.get('archivePassword'):
        return
    return item


def live_item(link, title):
    if not isinstance(link, dict):
        return
    kind = link.get('kind')
    if kind in EXTRAS:
        name = link.get('name') or kind.upper()
        if not isinstance(name,str) or re.search(r'[\x00-\x1f]|\bmod\b',name,re.I): return
        versions = re.findall(r'\bv(\d{1,3}\.\d{3}(?:\.\d{3})?)\b',name,re.I)
        if len(set(versions))>1: return
        row = dict(label=name, url=link.get('url'), version=next(iter(versions),''),
                   format='binary', filename=title+'.binary', sizeBytes=link.get('sizeBytes'))
        return normalize(row,title,live=True,extra=kind)
    if kind:
        return
    name = link.get('name')
    if not isinstance(name, str) or re.search(r'[\x00-\x1f]|dlc|patch|update|back\s*port|\bfix\b|part\s*\d+|\bmod\b', name, re.I):
        return
    versions = re.findall(r'(?<![\w.])v?(\d{2}\.\d{3}(?:\.\d{3})?)(?![\w.]|\s*[GMKT]i?B\b)', name, re.I)
    if len(versions) != 1:
        return
    row = dict(label=name, url=link.get('url'), version=versions[0], format='binary',
               filename=title + '.binary', sizeBytes=link.get('sizeBytes'))
    item = normalize(row, title, live=True)
    if not item or item['flow'] == 'direct':
        return
    item['filename'] = title + '-' + item['id'] + '.binary'
    item['bbFeed'] = 'live'
    return item


def read_feed(path, backup=False):
    if Path(path).stat().st_size > 32 * 1024**2:
        raise ValueError('Feed too large')
    data = json.loads(Path(path).read_bytes())
    if backup:
        data = data['catalog']
    games = data['games']
    if not isinstance(games, list) or len(games) < 500 or data.get('count') != len(games):
        raise ValueError('Incomplete snapshot')
    records = []
    for game in games:
        title = game.get('id')
        if game.get('category') not in ('game', *EXTRAS) or not re.fullmatch('PPSA[0-9]{5}', str(title)):
            continue
        for link in game.get('links') or []:
            if isinstance(link,dict) and not link.get('kind') and game['category'] in EXTRAS:
                link = dict(link,kind=game['category'])
            item = live_item(link, title)
            if item:
                records.append((title, item))
    if not records:
        raise ValueError('No compatible records')
    return records


def mirror_key(url):
    try:
        u = urlsplit(url or '')
        host = (u.hostname or '').removeprefix('www.')
    except ValueError:
        return None
    if host in ('vik1ngfile.site', 'vik1ngf1le.online'):
        host = 'vikingfile.com'
    return (host, unquote(u.path).rstrip('/'))


def supplement(groups, paths, directory, root):
    # Read the delta as data only. Never follow a URL from the catalog at build time.
    try:
        delta = json.loads((directory / 'delta.json').read_bytes())['releases']
        for title in paths:
            for row in delta.get(title) or []:
                item = normalize(row, title)
                if item:
                    groups[title].append(item)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        print('Optional catalog delta unavailable')
    for name in ('live', 'backup'):
        try:
            records = read_feed(directory / (name + '.json'), name == 'backup')
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            print('Skipping unavailable or incomplete BB feed:', name)
            continue
        print('Using BB feed:', name)
        # A link already catalogued under a different regional ID is ambiguous.
        known = {mirror_key(row.get(k)) for title in paths
                 for row in json.loads((root / (title + '.json')).read_text())
                 for k in ('browserUrl', 'url') if row.get(k)}
        known.update(mirror_key(item['url']) for group in groups.values() for item in group)
        owners = defaultdict(set)
        for title, item in records:
            owners[mirror_key(item['url'])].add(title)
        for source in paths:
            for existing in json.loads((root / (source + '.json')).read_text()):
                for field in ('browserUrl','url'):
                    if existing.get(field): owners[mirror_key(existing[field])].add(source)
        for title, item in records:
            key = mirror_key(item['url'])
            if title in paths and (key not in known or item.get("bbAddon")) and len(owners[key]) == 1:
                groups[title].append(item)
        return
    print('::warning::No live or backup feed available. Using static BlackBox mirrors.')


def generate(archive, root=ROOT, directory=None):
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
    if directory is not None:
        supplement(groups, paths, directory, root)
    if not groups:
        raise ValueError('No compatible BlackBox records')
    totals = Counter()
    for stale in root.glob('bb-PPSA[0-9][0-9][0-9][0-9][0-9].json'):
        stale.unlink()
    for title, rows in sorted(groups.items()):
        base = json.loads((root / (title + '.json')).read_text())
        def key(url):
            return re.sub(r'^https?://(?:www\.)?', '', url.split('#')[0]).rstrip('/')
        original = {key(v.get(field) or '') for v in base for field in ('url', 'browserUrl')}
        seen = set()
        extra = []
        for item in rows:
            k = key(item['url'])
            if k in seen or (k in original and not item.get('bbAddon')): continue
            if not item.get('bbAddon') and not any(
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
    generate(sys.argv[1], directory=Path(sys.argv[2]) if len(sys.argv) > 2 else None)
