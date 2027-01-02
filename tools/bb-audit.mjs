// Run after generating the BlackBox-only tree. No provider requests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {register} from 'node:module';
register(new URL('../app/state/download-queue-test-loader.mjs',import.meta.url),import.meta.url);
const {games,twins}=await import('../app/data/catalog.js');
const {createReleaseCache}=await import('../app/state/release-cache.js');
const {sourceSections}=await import('../app/game/sources.js');
const read=file=>fs.readFileSync('app/'+file,'utf8');
const cache=createReleaseCache(read);
const stats={ps4:0,ps5:0,empty:0,urls:0,webp:0,game:0,dlc:0,backport:0,fix:0};
const view=new Map();
const summary={selectable:0,unavailable:0,untracked:0};
function key(id,url){
 const u=new URL(url);
 return id+'|'+u.hostname.replace(/^www[.]/,'').replace(/^(vik1ngfile[.]site|vik1ngf1le[.]online)$/,'vikingfile.com')+
   decodeURIComponent(u.pathname).replace(/\/$/,'')+u.search+(['link-vault.org','mega.nz'].includes(u.hostname)?u.hash:'');
}
for(const game of [...games,...twins]){
  const path='data/releases/'+game.id+'.json';
  const raw=JSON.parse(read(path));
  assert(raw.every(r=>r.bbCatalog===true));
  assert.equal(new Set(raw.map(r=>r.id)).size,raw.length);
  assert.equal(game.platform,game.id.startsWith('CU')?'ps4':'ps5');
  assert(raw.every(r=>r.url.startsWith('https://') && (!r.bbAddon || ['dlc','backport','fix'].includes(r.category))));
  const releases=cache(path), sections=sourceSections(releases);
  const seen=new Set();
  function record(r,status){
    if(r.bbAlternate)return;
    seen.add(r.id);
    view.set(key(game.id,r.browserUrl||r.url),{status,category:r.category});
    summary[status]++;
  }
  for(const r of releases.notes||[])record(r,'unavailable');
  for(const section of sections)for(const {release:r} of section.items){
    const status=section.group==='unavailable'?'unavailable':'selectable';
    if(r.parts)for(const part of r.parts)for(const src of part.sources)record(src,status);
    else record(r,status);
  }
  summary.untracked+=raw.filter(r=>!seen.has(r.id)).length;
  const items=sections.filter(g=>g.group!=='unavailable').flatMap(g=>g.items);
  if(!items.length)stats.empty++;
  else stats[game.platform]++;
  if(game.art.cover)stats.urls++;
  if([game.art.cover,...game.art.coverFallbacks].some(s=>s?.includes('.webp')))stats.webp++;
  for(const {release} of items)stats[release.category||'game']++;
}
console.log('BB picker audit',stats);
assert(stats.ps4>1000 && stats.ps5>1000 && stats.webp>500 && stats.game>10000);
for(const kind of ['dlc','backport','fix'])assert(stats[kind]>0,kind);

console.log('Source accounting',summary);
assert.equal(summary.untracked,0,'Unaccounted release records');
if(process.argv[2]){
 const feed=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
 const totals={}, omissions={hidden:0,replaced:0,unexplained:0};
 const backupPath=process.argv[2].replace(/[^/]+$/,'backup.json');
 const panel=fs.existsSync(backupPath)?JSON.parse(fs.readFileSync(backupPath,'utf8')).overrides:feed.overrides;
 const hidden=new Set(panel?.hidden||[]);
 const replaced=new Set((panel?.custom||[]).filter(c=>c.sources?.length).map(c=>c.id));
 for(const [id,row] of Object.entries(panel?.overrides||{}))if(Array.isArray(row.sources))replaced.add(id);
 for(const g of (feed.catalog||feed).games){
   for(const l of g.links||[]){
     const kind=g.category==='game'?l.kind||'game':g.category;
     const counts=totals[kind]??={selectable:0,unavailable:0,absent:0,differentCategory:0};
     const item=view.get(key(g.id,l.url));
     if(!item)omissions[hidden.has(g.id)?'hidden':replaced.has(g.id)?'replaced':'unexplained']++;
     counts[item?.status||'absent']++;
     if(item&&kind!=='game'&&item.category!==kind)counts.differentCategory++;
   }
 }
 console.log('Feed comparison',totals,'Omissions',omissions);
}
