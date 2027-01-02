"""Account for explicit editorial removals before comparing source counts."""
import collections
import hashlib
import json
import re
import zipfile

def verify_counts(previous, old, stats, feeds, data):
    keys=('game','dlc','covers','backport','fix','editorial')
    drops=[k for k in keys if stats[k] < old['stats'].get(k,0)*.85]
    if not drops:
        return
    if 'covers' in drops or 'editorial' in drops:
        raise ValueError('Suspicious drop in '+str(drops))
    digest=old['sha256']
    if not re.fullmatch('[a-f0-9]{64}',digest):
        raise ValueError('Invalid prior catalog reference')
    path=previous.parent/(digest+'.zip')
    if not (0<path.stat().st_size==old['bytes']<=67108864) or hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
        raise ValueError('Previous catalog verification failed')
    panel=json.loads((feeds/'backup.json').read_bytes())['overrides']
    hidden=set(panel.get('hidden',[]))
    overrides={r['id']:r['sources'] for r in panel.get('custom',[]) if r.get('sources')}
    overrides.update({i:r['sources'] for i,r in panel['overrides'].items() if isinstance(r.get('sources'),list)})
    reasons={k:collections.Counter() for k in drops}
    def url(r):
        return (r.get('browserUrl') or r['url']).replace(' ','%20')
    with zipfile.ZipFile(path) as z:
        if sum(p.file_size for p in z.infolist())>268435456:
            raise ValueError('Previous catalog too large')
        for pack in z.namelist():
            if not re.fullmatch(r'data/catalog/pack-\d+\.json',pack):continue
            for name,raw in json.loads(z.read(pack)).items():
                m=re.fullmatch(r'data/releases/((?:PP|CU)SA\d{5})\.json',name)
                if not m:continue
                i=m[1]
                rows=[r for r in json.loads(raw) if r['category'] in drops]
                if not rows:continue
                target=data/'releases'/(i+'.json')
                current={url(r):r for r in json.loads(target.read_bytes())} if target.exists() else {}
                wanted={url(r) for r in overrides.get(i,[])}
                for row in rows:
                    u=url(row)
                    k=row['category']
                    if u in current:
                        why='kept' if current[u]['category']==k else 'unexplained'
                    elif i in hidden:
                        why='hidden'
                    elif i in overrides and u not in wanted and (not wanted or current):
                        why='replaced'
                    else:
                        why='unexplained'
                    reasons[k][why]+=1
    for k,counts in reasons.items():
        prior=old['stats'][k]
        expected=prior-counts['hidden']-counts['replaced']
        print('Catalog guard',k,'previous',prior,'candidate',stats[k],dict(counts),flush=True)
        if (sum(counts.values())!=prior or stats[k]<prior*.5 or
            stats[k]<expected*.85 or counts['kept']<expected*.85):
            raise ValueError('Suspicious drop in '+k+' after editorial checks')
