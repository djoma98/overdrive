import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRows,conflicts,replace,summary,submitBatch,kind} from './edition.js';
const r=(id,label,sizeBytes=10,provider='A')=>({id,label,provider,sizeBytes,url:'https://example.org/'+id});
const base=r('base','EUR Base v1.01'),alt=r('alt','EUR Base','', 'B');
const dlc=r('dlc','DLC Cars - A'),mirror=r('mirror','DLC Cars - B',20,'B'),dlc2=r('other','DLC Bonus');
const updates=[r('u','Update v1.02'),r('u2','Update v1.12')];
const list=[base,alt,...updates,dlc,mirror,dlc2,r('bp','Backport 4.xx'),r('fix','Fix 6.xx')];
const build=(list2=list,check=()=>null)=>buildRows(list2,()=>0,check);
test('A newer update wins, optional fixes stay off, distinct DLC remain separate',()=>{
 const rows=build();
 assert.deepEqual(summary(rows).chosen.map(x=>x.source.id),['base','u2','dlc','other']);
 assert.deepEqual(rows[2].choices,[dlc,mirror]);
 assert.equal(kind(r('x','Base + Update')),'full');
});
test('Replace only accepts a matching choice and preserves other rows',()=>{
 const rows=build(),key=rows[2].key;
 assert.deepEqual(replace(rows,key,alt,()=>null),rows);
 const next=replace(rows,key,mirror,()=>null);
 assert.equal(next[2].source,mirror);assert.equal(next[0],rows[0]);
 assert.equal(summary(next).bytes,50);
 next[2].enabled=false;
 assert.equal(summary(next).bytes,30);
 assert.equal(summary(next,{base:{bytes:22}}).bytes,42);
});
test('Missing sizes and installed entries are not silently counted',()=>{
 const rows=build([base,alt,dlc],r=>r===base?'installed':'');
 assert.equal(rows[0].enabled,false);
 const next=replace(rows,'full',alt,()=>null);
 assert.equal(next[0].enabled,false);
 next[0].enabled=true;
 assert.equal(summary(next).unknown,1);
});
test('Region, title, platform and version conflicts are surfaced',()=>{
 assert.match(conflicts(r('u','USA Update v1.02'),base),/region/);
 assert.match(conflicts(r('u','Update v1.00'),base),/newer/);
 assert.match(conflicts({titleId:'CUSA12345'},{titleId:'CUSA54321'}),/title/);
 assert.match(conflicts({platform:'ps4'},{platform:'ps5'}),/platform/);
 assert.equal(conflicts(r('u','Update'),base),'');
});
test('Bundles do not double-select DLC and distinct mirrors do not queue twice',()=>{
 const rows=build([r('f','Base + DLC'),dlc,mirror]);
 assert.equal(summary(rows).chosen.length,1);
 assert.equal(rows[1].choices.length,2);
});
test('Only selected rows go to service, in order, and rejection stops submission',async()=>{
 const rows=build(),calls=[],saved=[];
 rows[1].enabled=false;
 const q={async enqueueConfirmed(g,r,root,opts){calls.push(r.id);assert.equal(root,'/data');assert.equal(opts.debrid,'torbox');if(r===dlc)throw Error('Busy');return g.id+'/'+r.id;}};
 await assert.rejects(submitBatch(q,{id:'x'},summary(rows).chosen,'/data',()=>({debrid:'torbox'}),row=>saved.push(row.source.id)),/Busy/);
 assert.deepEqual(calls,['base','dlc']);assert.deepEqual(saved,['base']);
});
test('An unconfirmed reply does not count as queued',async()=>{
 await assert.rejects(submitBatch({enqueue:()=>null},{id:'x'},build(),'/data',()=>({}),()=>assert.fail()),/confirmation/);
});
test('Generic pack mirrors collapse across host, archive and uploader labels',()=>{
 const rows=build([base,r('a','DLCs FPKG - Viki'),r('b','DLC · @Example - Rootz'),r('c','DLCs FPKG [MoCha] (pw: Example)'),r('d','DLC Cars')]);
 assert.equal(rows.length,3);assert.equal(rows[1].choices.length,3);
 assert.equal(rows[1].ambiguous,true);assert.equal(rows[1].enabled,false);
 assert.equal(rows[2].enabled,true);
});

import {contentGroups} from './content-groups.js';
test('conflicting base and add-on metadata stays manual across mirrors',()=>{
 const full={...base,record:'one',sizeBytes:50465865728,category:'game'};
 const duplicate={...dlc,record:'one',sizeBytes:full.sizeBytes,category:'dlc',bbAddon:true};
 for(const suspect of [duplicate,{...duplicate,record:'other',label:'Game + DLC'},{...duplicate,record:'other',label:'Full game with DLC'}]){
   const releases=[full,suspect,dlc2];
   const groups=contentGroups([{group:'direct',items:releases.map(release=>({release}))}]);
   assert.equal(groups.find(g=>g.group==='review').items[0].release,suspect);
   assert.deepEqual(buildRows(releases,x=>x[0],()=>null).flatMap(x=>x.choices),[full,dlc2]);
 }
 const separate={...duplicate,record:'another'};
 assert.equal(buildRows([full,separate],x=>x[0],()=>null).length,2);
});
