import {register} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {withBlackBox} from './blackbox.js';
register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createReleaseCache}=await import('./release-cache.js');
const {sourceSections,preferredRelease}=await import('../game/sources.js');
const {sourceKind}=await import('./download-sources.js');
const titleId='PPSA00001', path='data/releases/'+titleId+'.json';
const base={id:'a', version:'v01.003', label:'EUR Base', url:'https://vikingfile.com/f/abc#intro'};
const row={source:'blackbox-extra',titleId,version:'01.003',id:'b',url:'https://filekeeper.net/abcdefghijkl'};
test('preserve normal catalog, reject mismatched regions, versions and duplicate URLs',()=>{
  function merge(extra, existing=base) {
    return JSON.parse(withBlackBox(p=>p===path?JSON.stringify([existing]):extra)(path));
  }
  assert.deepEqual(merge('broken'),[base]);
  assert.deepEqual(merge(JSON.stringify([row,row,{...row,id:'c',url:row.url+'#other'}])),[base,row]);
  for (const change of [{label:'USA Base'}, {titleId:'PPSA00002'}, {version:'01.002'},
    {url:'https://vik1ngfile.site/f/abc'}, {id:'a'}])
    assert.deepEqual(merge(JSON.stringify([{...row,...change}])),[base]);
  const updated={...base,version:'01.004'};
  assert.deepEqual(merge(JSON.stringify([row]),updated),[updated]);
});
test('staged BB packs reach the picker via Overdrive’s source filters',t=>{
  const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const cache=createReleaseCache(withBlackBox(read));
  const files=fs.readdirSync(new URL('../data/releases/',import.meta.url)).filter(f=>f.startsWith('bb-'));
  if (!files.length && !process.env.BB_REQUIRED) return t.skip('Generate BB data first');
  const hosts={};
  let count=0;
  for (const file of files) {
    const releases=cache('data/releases/'+file.slice(3));
    const rows=sourceSections(releases).flatMap(s=>s.items.map(i=>i.release)).filter(r=>r.source==='blackbox-extra');
    if (rows.length) count++;
    for (const r of rows) {
      const kind=sourceKind(r);
      assert.ok(['filekeeper','vikingfile','direct','akirabox'].includes(kind),kind);
      hosts[kind]=(hosts[kind]||0)+1;
    }
    const originals=releases.filter(r=>r.source!=='blackbox-extra');
    const old=originals[preferredRelease(originals)];
    if (old && !old.unavailableReason && old.category==='game' && !/dlc|patch|update/i.test(old.label || ''))
      assert.equal(releases[preferredRelease(releases)]?.id,old.id);
  }
  console.log('BB in picker:',count,'titles',hosts);
  assert.ok(count>0);
});

test('versionless standalone extras remain selectable beside the original game', async()=>{
  const {contentGroups}=await import('../game/content-groups.js');
  const {installCheck}=await import('./installed-games.js');
  for(const category of ['dlc','backport','fix']){
    const extra={...row,version:'',label:category==='dlc'?'DLC':category==='backport'?'Backport files':'Fix',category,
      provider:'FileKeeper',bbAddon:true,format:'binary',filename:'addon.binary'};
    const primary={...base,provider:'VikingFile',format:'binary',filename:'base.binary'};
    const cache=createReleaseCache(withBlackBox(p=>JSON.stringify(p===path?[primary]:[extra,extra])));
    const items=cache(path);
    assert.equal(items.length,2);
    assert.equal(preferredRelease(items),0);
    assert.equal(contentGroups(sourceSections(items)).at(-1).group,category);
    assert.equal(installCheck({}, {},extra).state,'none');
  }
});
