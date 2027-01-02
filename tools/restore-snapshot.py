"""Restore a previously published data-only catalog after HTTP failure."""
import hashlib, io, json, re, shutil, subprocess, sys, zipfile
from pathlib import Path

def check(ok):
    if not ok:
        raise ValueError("Invalid published catalog. Stopping build.")

def read(name):
    return subprocess.check_output(['git','show',sys.argv[1]+':'+name])

def encode(data):
    return json.dumps(data,ensure_ascii=True,separators=(',',':'),allow_nan=False)

m=json.loads(read('manifest.json'))
digest=m['sha256']
check(m['schema']==1 and re.fullmatch('[a-f0-9]{64}',digest) and 0<m['bytes']<=67108864)
raw=read(digest+'.zip')
check(len(raw)==m['bytes'] and hashlib.sha256(raw).hexdigest()==digest)
z=zipfile.ZipFile(io.BytesIO(raw))
check(len(z.namelist())==len(set(z.namelist())) and sum(p.file_size for p in z.infolist())<268435456)
idx=json.loads(z.read('index.json'))
check(idx['schema']==1 and idx['count']==m['count'] and 3800<=m['count']<=20000)
groups={'games':[],'twins':[]}
formats={}
for n,kind in enumerate(idx['chunks']):
    for item in json.loads(z.read('titles-%d.json'%n)):
        key=item['id']
        check(re.fullmatch('(?:CU|PP)SA[0-9]{5}',key) and key not in formats)
        formats[key]=item.pop('bbFormats')
        groups[kind].append(item)
check(len(formats)==m['count'])
base='data/catalog/'
index=json.loads(z.read(base+'index.json'))
files=index['files']
check(index['format']==1 and set(files)=={'data/'+k+'/'+i+'.json' for k in ('pages','releases') for i in formats})
data={}
for pack in set(files.values()):
    check(re.fullmatch(r'pack-[0-9]+\.json',pack))
    for name,content in json.loads(z.read(base+pack)).items():
        check(files.get(name)==pack and name not in data)
        rows=json.loads(content)
        if name.startswith('data/releases/'):
            check(isinstance(rows,list) and all(r.get('bbCatalog') is True and r['url'].startswith('https://') for r in rows))
        else:
            check(isinstance(rows,dict))
        data[name]=content
check(data.keys()==files.keys())
groups['features']=sorted({v for k in ('games','twins') for item in groups[k] for v in item['features']})
root=Path('app/data')
for folder in ('pages','releases'):
    shutil.rmtree(root/folder)
    (root/folder).mkdir()
for name,raw in data.items():
    (Path('app')/name).write_text(raw)
(root/'catalog.js').write_text(''.join('export const '+k+'='+encode(v)+';\n' for k,v in groups.items()))
(root/'formats.js').write_text('export const formats='+encode(formats)+';\n')
(root/'extra-posters.js').write_text('export const posters={};\n')
Path('app/state/bb-build.js').write_text('export const bundledHash='+encode(digest)+';\n')
print('Bundled prior catalog',digest[:12],m['generated'],len(formats),'titles')
