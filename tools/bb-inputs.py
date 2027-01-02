"""Use validated published data as a base only if a full import is unavailable."""
import json, re, subprocess, sys, zipfile
from pathlib import Path
root=Path(sys.argv[1])
def load(name):
    f=root/(name+'.json')
    return json.loads(f.read_bytes()) if f.exists() else {}
def unavailable(reason):
    print('::error::'+reason+'. Keeping previous catalog.',flush=True)
    sys.exit(22)
def complete(o):
    return isinstance(o,dict) and isinstance(o.get('games'),list) and len(o['games'])>=1500 and len(o['games'])==o.get('count')
live=load('live')
backup=load('backup')
if not complete(live) and not complete(backup.get('catalog')):
    unavailable('No complete live or backup feed')
if not backup:
    panel=load('overrides')
    if not panel:unavailable('No editorial feed')
    if not isinstance(panel.get('overrides'),dict) or not isinstance(panel.get('hidden'),list):
        raise ValueError('Invalid live overrides')
    (root/'backup.json').write_text(json.dumps({'overrides':panel}))
archive=root/'blackbox.zip'
delta=root/'delta.json'
native=False
if archive.exists():
    with zipfile.ZipFile(archive) as z:
        names={name.partition('/')[2] for name in z.namelist()}
        native={'native/data/catalog.js','LIVE/catalog.json',*('catalog/'+n+'.json' for n in ['spsx','d3athly','games','catalogue-ps4','catalogue-v2','catalog','releases'])}<=names
if native and delta.exists():
    print('Full upstream catalog import')
    sys.exit(0)
# The published index already includes the prior delta. Never substitute a
# blank delta on top of an older upstream archive, which could undo removals.
print('::warning::Incremental refresh from verified bb-catalog plus available feeds. Missing upstream deletions may lag.',flush=True)
subprocess.run(['git','fetch','--no-tags','--depth=1','origin','refs/heads/bb-catalog'],check=True)
ref=subprocess.check_output(['git','rev-parse','FETCH_HEAD'],text=True).strip()
subprocess.run([sys.executable,'tools/restore-snapshot.py',ref],check=True)
data=Path('app/data')
groups={}
for line in (data/'catalog.js').read_text().splitlines():
    key,raw=line.removeprefix('export const ').split('=',1)
    groups[key]=json.loads(raw.removesuffix(';'))
lines=[]
def encode(o):
    return json.dumps(o,ensure_ascii=True,separators=(',',':'))
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
    for group in ['games','twins']:
        if group=='twins':lines.append('var twins = [')
        for g in groups[group]:
            i=g['id']
            if not re.fullmatch(r'(CU|PP)SA[0-9]{5}',i): raise ValueError('Invalid ID')
            lines.append(encode(g))
            for kind in ['pages','releases']:
                z.write(data/kind/(i+'.json'),'base/native/data/'+kind+'/'+i+'.json')
    z.writestr('base/native/data/catalog.js','\n'.join(lines))
    z.writestr('base/LIVE/catalog.json','{"games":[]}')
    for key in ['spsx','d3athly','games','catalogue-ps4','catalogue-v2','catalog','releases']:
        z.writestr('base/catalog/'+key+'.json','{}')
if not delta.exists():
    delta.write_text('{"games":[],"releases":{},"removed":[],"pages":{}}')
