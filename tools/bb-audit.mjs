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
for(const game of [...games,...twins]){
  const path='data/releases/'+game.id+'.json';
  const raw=JSON.parse(read(path));
  assert(raw.every(r=>r.bbCatalog===true));
  assert.equal(new Set(raw.map(r=>r.id)).size,raw.length);
  assert.equal(game.platform,game.id.startsWith('CU')?'ps4':'ps5');
  assert(raw.every(r=>r.url.startsWith('https://') && (!r.bbAddon || ['dlc','backport','fix'].includes(r.category))));
  const items=sourceSections(cache(path)).filter(g=>g.group!=='unavailable').flatMap(g=>g.items);
  if(!items.length)stats.empty++;
  else stats[game.platform]++;
  if(game.art.cover)stats.urls++;
  if([game.art.cover,...game.art.coverFallbacks].some(s=>s?.includes('.webp')))stats.webp++;
  for(const {release} of items)stats[release.category||'game']++;
}
console.log('BB picker audit',stats);
assert(stats.ps4>1000 && stats.ps5>1000 && stats.webp>500 && stats.game>10000);
for(const kind of ['dlc','backport','fix'])assert(stats[kind]>0,kind);
