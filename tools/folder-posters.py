"""Collect BlackBox poster candidates by catalog title ID, never by fuzzy title."""
import json, re, sys, zipfile
from pathlib import Path
from urllib.parse import urlsplit

HOSTS = set("""pegasus-dl.dev cdn.prosperopatches.com dlpsgame.com m.media-amazon.com
cdn.jsdelivr.net upload.wikimedia.org raw.githubusercontent.com www.superpsx.com
external-preview.redd.it cdn.loaded.com preview.redd.it i.pinimg.com cdn.orbispatches.com
archive.org store.playstation.com apollo2.dl.playstation.net image.api.playstation.com i128.fastpic.org i129.fastpic.org
shared.akamai.steamstatic.com i0.wp.com pub-ce6b40c14d144a128552570bcf6bb628.r2.dev
cdn.cloudflare.steamstatic.com cdn.akamai.steamstatic.com images.igdb.com""".split())

def collect(root, archive):
    result = {}
    def add(key, *urls):
        if not isinstance(key,str) or not re.fullmatch('(?:PP|CU)SA[0-9]{5}',key): return
        for url in urls:
            if isinstance(url,list):
                for value in url:
                    if isinstance(value,str): add(key,value)
                continue
            if not isinstance(url,str) or len(url)>1024 or re.search(r'[\s\\\x00-\x1f]',url): continue
            try: parsed=urlsplit(url)
            except ValueError: continue
            if parsed.scheme!='https' or not parsed.path or parsed.fragment: continue
            if parsed.netloc not in HOSTS and not parsed.netloc.endswith('.archive.org'): continue
            choices=result.setdefault(key,[])
            if url not in choices: choices.append(url)
    def feed(name):
        try: return json.loads((root/(name+'.json')).read_bytes())
        except (ValueError, OSError): return {}
    for data in (feed('live'),feed('backup'),feed('delta')):
        if not isinstance(data,dict): continue
        data=data.get('catalog',data)
        if not isinstance(data,dict) or not isinstance(data.get('games'),list): continue
        for entry in data['games']:
            if not isinstance(entry,dict): continue
            game=entry.get('line',entry)
            if not isinstance(game,dict) or game.get('category','game')!='game': continue
            art=game.get('art') if isinstance(game.get('art'),dict) else {}
            add(game.get('id'),game.get('poster'),art.get('cover'),art.get('coverFallbacks'))
    with zipfile.ZipFile(archive) as z:
        def rows(name):
            for member in z.infolist():
                if member.filename.partition('/')[2]!='catalog/'+name+'.json' or member.file_size>33554432: continue
                try: blob=json.loads(z.read(member))
                except ValueError: continue
                if isinstance(blob,dict): blob=blob.get('releases')
                if isinstance(blob,list): return [r for r in blob if isinstance(r,dict)]
            return []
        for member in z.infolist():
            if member.file_size>33554432: continue
            name=member.filename.partition('/')[2]
            if name not in ('LIVE/catalog.json','catalog/spsx.json','catalog/d3athly.json'):continue
            payload=json.loads(z.read(member))
            for entry in payload.get('packages',payload.get('games',[])):
                art=entry.get('art') or {}
                add(entry.get('titleId') or entry.get('id'),entry.get('posterUrl'),art.get('cover'),art.get('coverFallbacks'))
        games={g['id']:g for g in rows('games') if isinstance(g.get('id'),str)}
        for name in ('catalogue-v2','catalogue-ps4','catalog','releases'):
            for row in rows(name):
                for obj in (row,games.get(str(row.get('gameId')),{})):
                    add(row.get('titleId'),obj.get('cover'),obj.get('coverFallback'),obj.get('artworkCandidates'))
        # The native index carries some covers and alternate art absent from release rows.
        native=next((m for m in z.infolist() if m.filename.partition('/')[2]=='native/data/catalog.js' and m.file_size<16777216),None)
        heroes={}
        if native:
            for line in z.read(native).decode('utf-8','replace').splitlines():
                try: row=json.loads(line.strip().rstrip(','))
                except ValueError: continue
                if not isinstance(row,dict) or not isinstance(row.get('art'),dict): continue
                art=row['art']
                add(row.get('id'),art.get('cover'),art.get('coverFallbacks'))
                if isinstance(row.get('id'),str): heroes[row['id']]=[art.get('hero')]
        for name in ('catalogue-ps4','catalogue-v2','catalog','releases'):
            for row in rows(name):
                if isinstance(row.get('titleId'),str):
                    heroes.setdefault(row['titleId'],[]).extend([row.get('hero'),row.get('heroFallback')])
        for key,urls in heroes.items(): add(key,urls)
    return result

if __name__=='__main__':
    posters=collect(Path(sys.argv[1]),sys.argv[2])
    if posters:
        Path('app/data/extra-posters.js').write_text('export const posters = '+json.dumps(posters,sort_keys=True,indent=1)+';\n')
    print('BlackBox titles with art:',len(posters))
