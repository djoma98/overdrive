"""Compile BlackBox JSON and literal catalog rows, without evaluating external code."""
import collections, hashlib, json, re, runpy, shutil, sys, tempfile, zipfile
from pathlib import Path
from urllib.parse import urlsplit
from blackbox import live_item, mirror_key, EXTRAS
from datetime import datetime, timezone

ID=re.compile(r'(?:CU|PP)SA[0-9]{5}')
HOSTS=set("""blinkupload.com ffdl.cybar.to mocha.my superpsx.com itsfileditchfiles.st fileditchalbums.st keepshield.org disk.yandex.ru vault14.link-vault.org nextport-dl.a-fzc17.workers.dev pippo26442999.github.io vikingfile.com akirabox.com 1fichier.com mediafire.com filekeeper.net datanodes.to archive.org buzzheavier.com akirabox.to datavaults.co gofile.io ranoz.gg rapidgator.net vik1ngfile.site filecrypt.cc link-vault.org rootz.so transfer.it mega.nz github.com urlvanish.com fuckingfast.net fileditchfiles.st tinyurl.com theditch.st 1024terabox.com ts.buzzheavier.com datanodes.co vik1ngf1le.online""".split())
def text(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def valid(url):
    try:
        u=urlsplit(url)
        return (u.scheme=='https' and u.netloc.lower().removeprefix('www.') in HOSTS and
                len(url)<3000 and not re.search(r'[\x00-\x20\\]|[?&](?:token|access_token|api_key|signature)=',url,re.I))
    except (TypeError,ValueError,AttributeError): return False

def compile_data(archive,feeds,out):
    z=zipfile.ZipFile(archive)
    members={m.filename.partition('/')[2]:m for m in z.infolist() if m.file_size<=33554432}
    def read(name):return z.read(members[name]).decode('utf8')
    def data(name):
        obj=json.loads(read('catalog/'+name+'.json'))
        return obj if isinstance(obj,list) else obj.get('releases',obj.get('packages',[]))
    def feed(name):
        path=feeds/(name+'.json')
        try:return json.loads(path.read_bytes())
        except (OSError,ValueError):return {}
    native=read('native/data/catalog.js')
    games={};twins=set();rows=collections.defaultdict(list);pages={};keys=collections.defaultdict(set)
    ids=collections.defaultdict(set)
    def game(g,twin=False):
        i=g.get('id')
        if not isinstance(i,str) or not ID.fullmatch(i) or not isinstance(g.get('title'),str) or not g['title'].strip():return
        if g.get('platform')!=('ps4' if i.startswith('CU') else 'ps5'):return
        if not isinstance(g.get('art'),dict):g['art']={}
        games[i]=g
        if twin: twins.add(i)
        else: twins.discard(i)
    index={}
    logos=set()
    counts=collections.Counter()
    def add(i,r):
        if not isinstance(r,dict) or not ID.fullmatch(i) or not valid(r.get('url')) or (r.get('browserUrl') and not valid(r['browserUrl'])):return
        if not re.fullmatch(r'[a-zA-Z0-9_.-]{1,180}',str(r.get('id') or '')) or not re.fullmatch(r'[^/\\:\x00-\x1f]{1,220}',r.get('filename') or '') or r['filename'].startswith('.'):return
        if r.get('platform') and r['platform']!=('ps4' if i.startswith('CU') else 'ps5'):return
        if not all(isinstance(r.get(k),str) for k in ('provider','format','label')):return
        if r.get('titleId') and not ID.fullmatch(r['titleId']):return
        if r.get('health')=='dead':
            r=dict(r,unavailableReason='Reported dead')
        url=r.get('browserUrl') or r['url']
        if r.get('unavailableReason')=='Unverified file or unsupported host' and url==r['url']:
            match=re.fullmatch(r'https://(?:www\.)?(rootz\.so/d/[\w-]{4,32}|blinkupload\.com/[a-z]/[\w-]{16}|buzzheavier\.com/[a-z0-9]{12}|datanodes\.(?:to|co)/[a-z0-9]{12}(?:/[^?#\\\s]+)?)/?',url,re.I)
            if match:
                r=dict(r,browserUrl=url,requiresBrowser=True,flow=match[1].split('.')[0].lower())
                r.pop('unavailableReason')
        label=r['label']
        if (r.get('format')=='binary' and not r.get('bbAddon') and
            not re.search(r'\b(?:full|game|base|incl\w*|with)\b|\+\s*(?:all\s+)?dlc|\bpart\s*\d+',label,re.I)):
            kind=('dlc' if re.search(r'\bdlcs?\b',label,re.I) else
                  'backport' if re.search(r'\bback[ -]?port(?:s| files)?\b',label,re.I) else
                  'fix' if re.search(r'\bfix(?:es)?\b',label,re.I) else None)
            if kind:r=dict(r,category=kind,bbAddon=True,source='blackbox-extra')
        url=r.get('browserUrl') or r['url']
        u=urlsplit(url)
        key=(mirror_key(url),u.query,u.fragment if u.hostname.removeprefix('www.') in ('link-vault.org','mega.nz') else '')
        if key in keys[i]:
            prev=index[i,key]
            if r.get('bbExplicit') and not prev.get('bbExplicit'):
                prev.update(category=r['category'],bbAddon=True,bbExplicit=True,source='blackbox-extra',label=r['label'])
            if r.get('health')=='dead':
                prev.update(health='dead',unavailableReason='Reported dead')
            counts['duplicate']+=1
            return
        if r['id'] in ids[i]:
            r=dict(r,id='bb'+hashlib.sha256((i+url).encode()).hexdigest()[:24])
            if r['id'] in ids[i]:raise ValueError('Duplicate source ID')
        keys[i].add(key);ids[i].add(r['id'])
        index[i,key]=dict(r,bbCatalog=True)
        rows[i].append(index[i,key])
    block=False
    for line in native.splitlines():
        if line.strip().startswith('var twins ='):block=True
        if not line.strip().startswith('{'):continue
        asset='"logo": gtaViLogo' in line
        line=re.sub(r'\\x([\da-fA-F]{2})',r'\\u00\1',line.strip().rstrip(',').replace('"logo": gtaViLogo','"logo": null'))
        entry=json.loads(line)
        if asset:logos.add(entry['id'])
        game(entry,block)
    if len(games)<4000:raise ValueError('Native index incomplete')
    delta=feed('delta')
    if not isinstance(delta.get('games'),list) or not isinstance(delta.get('releases'),dict):raise ValueError('Missing delta')
    for record in delta['games']:game(record['line'],record['block']=='twins')
    removed=set(delta.get('removed',[]))
    for i in removed:games.pop(i,None)
    for i,group in delta['releases'].items():
        for r in group or []:add(i,r)
    for name in sorted(members):
        m=re.fullmatch(r'native/data/(pages|releases)/((?:CU|PP)SA[0-9]{5})\.json',name)
        if not m:continue
        kind,i=m.groups()
        if i in removed:continue
        obj=json.loads(read(name))
        if kind=='pages':pages[i]=obj
        else:
            for r in obj:add(i,r)
    for i,p in delta.get('pages',{}).items():
        if isinstance(p,dict):pages[i]=p
    artwork=runpy.run_path('tools/folder-posters.py')['collect'](feeds,archive)
    def register(i,obj):
        if not isinstance(i,str) or not ID.fullmatch(i) or i in removed:return
        title=obj.get('title')
        if i not in games and isinstance(title,str) and title.strip():
            game(dict(id=i,title=title[:300],platform='ps4' if i.startswith('CU') else 'ps5',providers=[],
                      genres=[],features=[],releaseDate='',publisher='',developer='',recommendations=0,art={}))
        if obj.get('description') and not pages.get(i,{}).get('summary'):
            pages.setdefault(i,dict(about=[],shots=[]))['summary']=str(obj['description'])[:1800]
    def link(i,l):
        if not isinstance(i,str) or not ID.fullmatch(i) or not isinstance(l,dict) or i in removed:
            counts['invalid or removed title']+=1
            return
        url=l.get('url')
        if isinstance(url,str) and ' ' in url and url.startswith('https://'):
            url=url.replace(' ','%20')
            l=dict(l,url=url)
        if not valid(url):
            counts['invalid URL or unapproved host']+=1
            return
        label=re.sub(r'[\x00-\x1f]',' ',str(l.get('name') or l.get('kind') or 'Game'))[:180]
        kind=l.get('kind')
        item=live_item(l,i) if i.startswith('PPSA') else None
        if i.startswith('PPSA') and not item and not l.get('kind') and re.search(r'\b(?:full|game|base|fpkg|exfat|dump|folder|zstd)\b',str(l.get('name')),re.I) and not re.search(r'dlc|patch|update|fix|backport|part\s*\d|mod',str(l.get('name')),re.I):
            # No invented version. Keep explicit full-game labels without version numbers.
            from blackbox import normalize
            item=normalize(dict(url=l.get('url'),label=l.get('name'),version='',filename=i+'.binary',format='binary'),i,live=True,allow_missing=True)
            if item:
                if item['flow']=='direct':item['unavailableReason']='Unverified direct file'
                item.update(version='',filename=i+'-'+item['id']+'.binary')
        if not item:
            host=urlsplit(url).netloc.lower().removeprefix('www.')
            rid='bb'+hashlib.sha256((i+url).encode()).hexdigest()[:20]
            item=dict(id=rid,titleId=i,platform='ps4' if i.startswith('CU') else 'ps5',provider=host,
                      category=kind if kind in EXTRAS else 'game',label=label,filename=i+'-'+rid+'.binary',
                      format='binary',version='',flow='browser',requiresBrowser=True,url=url,browserUrl=url,
                      unavailableReason='Unverified file or unsupported host')
        if kind in EXTRAS:item.update(bbExplicit=True,bbAddon=True,source='blackbox-extra',category=kind)
        if l.get('health')=='dead':item['health']='dead'
        if l.get('partOnly') is True:item['partOnly']=True
        if isinstance(l.get('unavailableReason'),str) and l['unavailableReason']:
            item['unavailableReason']=l['unavailableReason'][:160]
        add(i,item)
    live=feed('live')
    if len(live.get('games',[]))<1500 or live.get('count')!=len(live['games']):live=feed('backup').get('catalog',{})
    if len(live.get('games',[]))<1500 or live.get('count')!=len(live['games']):raise ValueError('Incomplete live and backup feeds')
    for g in live['games']:
        i=g.get('id')
        if i not in games or g.get('category')=='game':register(i,g)
        for l in g.get('links',[]):
            if g.get('category') in EXTRAS:l=dict(l,kind=g['category'])
            link(i,l)
    for g in json.loads(read('LIVE/catalog.json'))['games']:
        i=g.get('id')
        register(i,g)
        for r in g.get('releases',[]):
            label=r.get('label') or ''
            link(i,dict(url=r.get('url'),name=label,kind='dlc' if label.lower().startswith('dlc') else None))
    for name in ['spsx','d3athly']:
        for obj in data(name):
            i=obj.get('titleId')
            if obj.get('category','game')=='game':register(i,obj)
            for l in obj.get('downloadLinks') or []:
                link(i,dict(l,kind=obj['category']) if obj.get('category') in EXTRAS else l)
    names={x['id']:x for x in data('games')}
    for name in ['catalogue-ps4','catalogue-v2','catalog','releases']:
        for r in data(name):
            i=r.get('titleId')
            if not isinstance(i,str) or not ID.fullmatch(i):continue
            register(i,dict(names.get(r.get('gameId'),{}),**r))
            url=r.get('url','')
            if not valid(url):continue
            if urlsplit(url).netloc!='archive.org':
                link(i,dict(url=url,name='Game '+str(r.get('version',''))+' '+str(r.get('provider',''))))
                continue
            fmt=str(r.get('format','')).lower()
            if fmt not in ('pkg','ffpkg','exfat','ffpfs','ffpfsc','rar','7z','zip'):continue
            add(i,dict(id=r['id'],filename=r.get('filename'),format=fmt,provider='Archive.org',url=url,
                       requiresBrowser=False,category='game',version=str(r.get('version','')),flow='direct',
                       source='blackbox',label=str(r.get('region',''))+' Base',sizeBytes=r.get('sizeBytes') or None))
    # The curated overlay is independent of the choice of primary live feed.
    panel=feed('backup').get('overrides')
    if not isinstance(panel,dict) or not isinstance(panel.get('overrides'),dict) or not panel['overrides']:
        raise ValueError('Missing editorial backup, keep last catalog')
    hidden=set(panel.get('hidden') or [])
    pictures={}
    def picture(value):
        if not isinstance(value,str) or len(value)>1024 or re.search(r'[\s\\\x00-\x1f]',value):return
        try:u=urlsplit(value)
        except ValueError:return
        if u.scheme=='https' and u.netloc in pictureHosts and u.path and not u.fragment:return value
    pictureHosts=runpy.run_path('tools/folder-posters.py')['HOSTS'] | set(
        'img.pspkg.com pkg-zone.com www.nme.com media.rockstargames.com images8.alphacoders.com'.split())
    def apply_panel(i,obj):
        if not isinstance(i,str) or not ID.fullmatch(i) or i in removed or i in hidden:return
        register(i,obj)
        if i not in games:return
        g=games[i]
        for field in ['developer','publisher','releaseDate']:
            if isinstance(obj.get(field),str) and not g.get(field):g[field]=obj[field][:200]
        cover=picture(obj.get('cover'))
        if cover:pictures[i]=cover
        hero=picture(obj.get('hero'))
        if hero:g['art']['hero']=hero
        if 'sources' not in obj:return
        if not isinstance(obj['sources'],list):raise ValueError('Malformed source override')
        selected=[]
        for l in obj['sources']:
            counts['editorial input']+=1
            url=l.get('url')
            if isinstance(url,str):url=url.replace(' ','%20')
            if not valid(url):
                counts['editorial rejected']+=1
                continue
            u=urlsplit(url)
            key=(mirror_key(url),u.query,u.fragment if u.hostname.removeprefix('www.') in ('link-vault.org','mega.nz') else '')
            if (i,key) not in index:link(i,dict(l,url=url))
            r=index.get((i,key))
            if not r:raise ValueError('Editorial mapping failed for '+i)
            if r['id'] not in selected:selected.append(r['id'])
            if l.get('health')=='dead':r.update(health='dead',unavailableReason='Reported dead')
            if l.get('unavailableReason'):r['unavailableReason']=str(l['unavailableReason'])[:160]
            r['bbEditorial']=True
            # Keep the provider page a browser source. No fabricated alternate or direct file URL.
            if (u.netloc=='buzzheavier.com' and re.fullmatch('/[a-zA-Z0-9]{12}',u.path)
                and not u.query and not u.fragment and r.get('unavailableReason')=='Unverified file or unsupported host'):
                r.pop('unavailableReason')
                r.update(provider='Buzzheavier',flow='buzzheavier',requiresBrowser=True)
            name=l.get('name')
            if isinstance(name,str) and name.strip() and not re.search(r'[\x00-\x1f]',name):
                r['label']=name[:180]
            size=l.get('sizeBytes')
            if type(size)==int and 0<size<2**50 and not r.get('sizeBytes'):r['sizeBytes']=size
            filename=l.get('fileName')
            if isinstance(filename,str) and re.fullmatch(r'[^./\\:\x00-\x1f][^/\\:\x00-\x1f]{0,180}\.[A-Za-z0-9]{2,6}',filename):
                r['bbFilename']=filename
            if l.get('kind') in EXTRAS:
                r.update(bbAddon=True,bbExplicit=True,category=l['kind'],source='blackbox-extra')
            counts['editorial mapped']+=1
        if selected or not obj['sources']:
            byid={r['id']:r for r in rows[i]}
            rows[i]=[byid[k] for k in selected]
        else:raise ValueError('Override has no approved sources: '+i)
    for obj in panel.get('custom') or []:
        apply_panel(obj.get('id'),obj if obj.get('sources') else {k:v for k,v in obj.items() if k!='sources'})
    for i,obj in panel['overrides'].items():apply_panel(i,obj)
    for i in hidden:
        games.pop(i,None)
        rows.pop(i,None)
    if not counts['editorial mapped']:raise ValueError('Empty editorial sources')
    output={'games':[],'twins':[],'formats':{}}
    for d in ['pages','releases']:(out/d).mkdir(parents=True,exist_ok=True)
    linked={}
    for i,g in games.items():
        if g.get('work') and g.get('art',{}).get('cover'):
            linked.setdefault(g['work'],[]).append(g['art']['cover'])
    for i,g in games.items():
        group=rows[i]
        base=[r for r in group if not r.get('bbAddon') and not r.get('unavailableReason')]
        if not group and not g.get('work'):
            counts['no releases']+=1
            continue
        g['bbListed']=bool(group)
        art=g['art']
        if i in logos and not art.get('logo'):art['localLogo']='gtaViLogo'
        shots=[s.get('url') for s in pages.get(i,{}).get('shots',[]) if isinstance(s,dict)]
        if not str(art.get('hero') or '').startswith('https://'):
            art['hero']=next((u for u in shots if isinstance(u,str) and u.startswith('https://')),None)
        options=[art.get('cover'),*(art.get('coverFallbacks') or []),*artwork.get(i,[]),*linked.get(g.get('work'),[])]
        options=list(dict.fromkeys(x for x in options if isinstance(x,str) and x.startswith('https://')))
        options.sort(key=lambda u: 3 if 'archive.org/' in u else 2 if 'pic0.webp' in u else 0 if 'icon0.webp' in u and not art.get('cover','') else 1)
        if i in pictures:
            options=[pictures[i]]+[x for x in options if x!=pictures[i]]
        if not options and isinstance(art.get('hero'),str) and art['hero'].startswith('https://'):options.append(art['hero'])
        art['cover']=options[0] if options else None
        art['coverFallbacks']=options[1:]
        art.setdefault('tint','#212125')
        g['providers']=sorted({r['provider'].lower().replace('filekeeper.net','filekeeper').replace('1fichier.com','1fichier') for r in group if not r.get('unavailableReason')})
        g['direct']=any(not r.get('requiresBrowser') for r in base)
        output['twins' if i in twins else 'games'].append(g)
        fmt={'pkg':'pkg','ffpkg':'pkg','exfat':'exfat','ffpfs':'ffpfs','ffpfsc':'ffpfs','rar':'archive','zip':'archive','7z':'archive'}
        known={fmt[r['format']] for r in group if r['format'] in fmt}
        if known:output['formats'][i]=[k for k in ['pkg','exfat','ffpfs','archive'] if k in known]
        (out/'releases'/(i+'.json')).write_text(text(group))
        (out/'pages'/(i+'.json')).write_text(text(pages.get(i) or dict(about=[],summary='',shots=[])))
    print('Import accounting',counts,'unmatched IDs',len(set(rows)-set(games)))
    print('Games',len(output['games']),'twins',len(output['twins']),'sources',sum(map(len,rows.values())))
    return output

def package(archive,feeds,publish,install):
    pack=runpy.run_path('ps5-react/tools/resource_packs.py')['pack_resources']
    with tempfile.TemporaryDirectory() as tmp:
        base=Path(tmp)
        compiled=compile_data(archive,feeds,base/'data')
        files={p.relative_to(base):p for p in (base/'data').glob('*/*.json')}
        bundle=pack(files,{'data/catalog':['data/pages','data/releases']},base/'packs')
        games=compiled['games']+compiled['twins']
        totals=collections.Counter(g['platform'] for g in games)
        if totals['ps4']<2200 or totals['ps5']<1600 or len({g['id'] for g in games})!=len(games):raise ValueError('Catalog count or duplicate IDs')
        stats=collections.Counter()
        for g in games:
            if g['art'].get('cover'):stats['covers']+=1
            for r in json.loads((base/'data/releases'/(g['id']+'.json')).read_bytes()):
                stats[r['category']]+=1
                if r.get('bbEditorial'):stats['editorial']+=1
        print(totals,stats)
        if stats['covers']<3500 or stats['game']<25000 or not stats['dlc']:raise ValueError('Missing records')
        publish.mkdir(parents=True,exist_ok=True)
        path=publish/'stage.zip'
        def write(name,raw):
            item=zipfile.ZipInfo(name)
            item.compress_type=zipfile.ZIP_DEFLATED
            item.external_attr=0o100644<<16
            dst.writestr(item,raw)
        with zipfile.ZipFile(path,'w') as dst:
            for rel,p in sorted(bundle.items()):write(str(rel),p.read_bytes())
            chunks=[]
            for k in ['games','twins']:
                group=compiled[k]
                for n in range(0,len(group),96):
                    part=group[n:n+96]
                    raw=text([dict(entry,bbFormats=compiled['formats'].get(entry['id'],['unknown'])) for entry in part]).encode()
                    if len(raw)>262144:raise ValueError('Metadata pack overflow')
                    write('titles-'+str(len(chunks))+'.json',raw)
                    chunks.append(k)
            write('index.json',text(dict(schema=1,chunks=chunks,count=len(games))))
        digest=hashlib.sha256(path.read_bytes()).hexdigest()
        dest=publish/(digest+'.zip')
        path.replace(dest)
        manifest=dict(schema=1,sha256=digest,bytes=dest.stat().st_size,count=len(games),stats=dict(stats),
                      generated=datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z'))
        previous=publish/'manifest.json'
        if previous.exists():
            old=json.loads(previous.read_bytes())
            for key in ['game','dlc','covers','backport','fix','editorial']:
                if stats[key]<old['stats'].get(key,0)*.85:raise ValueError('Suspicious drop in '+key)
            if old['sha256']==digest:manifest=old
        previous.write_text(text(manifest))
        if install:
            target=Path('app/data')
            for k in ['pages','releases']:
                shutil.rmtree(target/k)
                shutil.copytree(base/'data'/k,target/k)
            features=sorted({f for g in games for f in g['features']})
            (target/'catalog.js').write_text(''.join('export const '+k+'='+text(v)+';\n' for k,v in (
                ('games',compiled['games']),('twins',compiled['twins']),('features',features))))
            (target/'formats.js').write_text('export const formats='+text(compiled['formats'])+';\n')
            (target/'extra-posters.js').write_text('export const posters={};\n')
            Path('app/state/bb-build.js').write_text('export const bundledHash='+text(digest)+';\n')

if __name__=='__main__':package(*map(Path,sys.argv[1:4]),'--install' in sys.argv)
