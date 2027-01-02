import {register} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
register(new URL('./download-queue-test-loader.mjs',import.meta.url),import.meta.url);
const {createServiceClient}=await import('./remote-service.js');
const {createReleaseCache}=await import('./release-cache.js');
const {createSourceResolver,sourceKind}=await import('./download-sources.js');
const {pausedSource,pausedFilter}=await import('./paused-hosts.js');
function setup(skew=0){
 let time=10000000, beat=time+skew, starts=0, moving=true;
 const events=[];
 const fs={mkdir(){},readFile:path=>path.endsWith('status.json')?JSON.stringify({protocol:1,heartbeat:beat,identity:'a',jobs:[{id:'x',state:'downloading'}]}):'{"identity":"a"}'};
 const advance=(ms=500)=>{time+=ms;if(moving)beat+=ms+3};
 const c=createServiceClient({fs,packages:{startService(){starts++;beat=time}},now:()=>time,sleep:async ms=>advance(ms),diagnostics:{emit:e=>events.push(e),error:e=>events.push(e)}});
 return {c,advance,events,get starts(){return starts},freeze:v=>moving=!v};
}
test('hour of drift, stale initial snapshot, idle controller and resumed heartbeat',async()=>{
 for(const offset of [-3600000,0,3600000]){
  const w=setup(offset);
  try{
   await Promise.all([w.c.ensure(),w.c.ensure()]);
   for(let i=0;i<7200;i++){w.advance();assert.ok(w.c.isLive());}
   assert.ok(w.events.includes('heartbeat.skew'));
   w.freeze(true);w.advance(5100);assert.equal(w.c.isLive(),false);
   w.freeze(false);await Promise.all([w.c.ensure(),w.c.ensure()]);
   assert.equal(w.starts,0);assert.equal(w.c.state.jobs[0].id,'x');
   w.freeze(true);w.advance(6000);await Promise.all([w.c.ensure(),w.c.ensure()]);
   assert.equal(w.starts,1);
  }finally{w.c.dispose()}
 }
});
const base={bbCatalog:true,format:'binary',label:'Game',requiresBrowser:true,unavailableReason:'Unverified file or unsupported host'};
const read=rows=>createReleaseCache(()=>JSON.stringify(rows))('data/releases/PPSA12345.json');
test('older snapshots recognize valid pages, quarantine dead and unsupported records',()=>{
 for(const [host,path,kind] of [['www.rootz.so','d/abcDE','rootz'],['blinkupload.com','f/1234567890abcdef','blinkupload'],['buzzheavier.com','123456789abc','buzzheavier'],['datanodes.co','123456789abc','datanodes']]){
  const row={...base,id:kind,url:'https://'+host+'/'+path,provider:host};
  assert.equal(sourceKind(row),kind);assert.equal(pausedFilter(host),false);
  const list=read([row,{...row,id:'dead',health:'dead'},{...row,id:'error',unavailableReason:'HTTP 403'}]);
  assert.equal(list.length,kind==='buzzheavier'?2:1);
  assert.equal(list.notes.length,2);
  assert.equal(read([{...row,url:'https://'+host+'.invalid/'+path}]).length,0);
 }
 assert.ok(pausedSource({url:'https://www.mediafire.com/f/123'}));
 assert.ok(pausedFilter('gofile.io'));
});
test('alternate uses advertised download action and refuses a cross-origin action',async()=>{
 const url='https://buzzheavier.com/abcde1234567',calls=[];
 let action='/abcde1234567/download';
 const resolver=createSourceResolver({http:{async request(u,options){
  calls.push(u);
  return {ok:true,status:200,url:u,headers:options.method==='HEAD'?{}:{'hx-redirect':'https://download.buzzheavier.com/d/test'},text:async()=>'<a hx-get="'+action+'">'};
 }}});
 const row={url,altLink:true,bbCatalog:true};
 assert.equal((await resolver.resolve(row)).rejectHtml,true);
 assert.equal(calls[1],url+'/download?alt=true');
 action='https://example.org/download';await assert.rejects(resolver.resolve(row),{name:'BrowserRequired'});assert.equal(calls.length,4);
});
test('multipart variants cannot merge unrelated add-ons or missing volumes',()=>{
 const row={...base,record:'test',provider:'VikingFile',unavailableReason:undefined};
 const list=read([1,2].map(i=>({...row,id:'p'+i,label:'Game.part0'+i,url:'https://vikingfile.com/f/test'+i})));
 assert.equal(list.length,1);assert.equal(list[0].parts.length,2);
 const parts=list[0].parts.map(p=>p.sources[0]);
 const gap=read([parts[0],{...parts[1],label:'Game.part03'}]);
 assert.match(gap[0].unavailableReason,/missing volumes/);
 const mixed=read([parts[0],{...parts[1],category:'dlc'}]);
 assert.equal(mixed.length,2);
 assert.ok(mixed.every(x=>x.parts.length===1));
});
