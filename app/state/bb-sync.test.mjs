import test from 'node:test';
import assert from 'node:assert/strict';
import {createSync} from './bb-sync.js';
function fixture(){
 const data=new Map(),base='/data/bb-v1',id='b'.repeat(64);
 const fs={readFile:p=>data.get(p),exists:p=>data.has(p),mkdir(){},writeFile:(p,v)=>data.set(p,v),
   remove:p=>data.delete(p),readDir:()=>[],removeAsync:async p=>data.delete(p),
   rename(a,b){for(const [k,v] of [...data])if(k===a||k.startsWith(a+'/')){data.set(b+k.slice(a.length),v);data.delete(k);}}};
 const m={schema:1,count:3500,bytes:100000,sha256:id,generated:'2026-12-30T00:00:00Z'};
 let requests=0;
 const http={request:async()=>{requests++;return {ok:true,text:async()=>JSON.stringify(m)}}};
 const dl={enqueue(o){assert.equal(o.sha256,id);return {done:Promise.resolve()}}};
 const archives={extract({destination:d}){
   const write=(p,v)=>data.set(d+'/'+p,JSON.stringify(v));
   const files={},chunks=[];
   for(let k=0;k<3500;k+=96){
     const group=[];
     for(let n=k;n<Math.min(3500,k+96);n++){
       const key='CUSA'+String(n).padStart(5,'0');
       group.push({id:key,title:key,art:{},genres:[],features:[],providers:[],bbFormats:[]});
       for(const type of ['releases','pages'])files['data/'+type+'/'+key+'.json']='pack-0000.json';
     }
     write('titles-'+chunks.length+'.json',group);chunks.push('games');
   }
   write('index.json',{schema:1,count:3500,chunks});write('data/catalog/index.json',{format:1,files});
   write('data/catalog/pack-0000.json',Object.fromEntries(Object.keys(files).map(k=>[k,'[]'])));
   return {done:Promise.resolve()};
 }};
 const open=headless=>createSync(fs,http,dl,archives,'/data',headless,'a'.repeat(64),()=>50000);
 return {http,m,open,data,dl,base,id,requests:()=>requests};
}
test('stages once, defers activation with a live service, then shares across processes',async()=>{
 const f=fixture(),s=f.open(false);
 await Promise.all([s.refresh(),s.refresh()]);await s.refresh();
 assert.equal(f.requests(),1);
 const path='/data/ps5-react/PPSA99058/service/ipc/status.json';
 f.data.set(path,'{"heartbeat":50000}');
 assert.equal(s.load(),null);assert.equal(f.open(true).load(),null);
 f.data.delete(path);assert.equal(s.load().games.length,3500);assert.equal(f.open(true).load().games.length,3500);
 f.data.delete(f.base+'/'+f.id+'/index.json');assert.equal(s.load(),null);
});
test('malformed manifest, failed checksum and an interrupted request keep bundled titles',async()=>{
 const f=fixture(),s=f.open(false);
 f.m.sha256='../bad';assert.match(await s.refresh(),/failed/);
 f.m.sha256=f.id;f.dl.enqueue=()=>({done:Promise.reject(Error('bad digest'))});
 assert.match(await s.refresh(),/failed/);assert.equal(s.load(),null);
 assert(!f.data.has(f.base+'/pending.json'));
});
test('rechecking the same verified revision avoids a second scan of all packs',async()=>{
 const f=fixture(),s=f.open(false);
 await s.refresh();
 const get=f.data.get.bind(f.data);
 let reads=0;
 f.data.get=p=>{if(p.includes('/pack-'))reads++;return get(p)};
 await s.refresh(true);
 assert.equal(reads,0);
 assert.equal(s.load().games.length,3500);
 assert.match(s.label(),/bbbbbbb/);
});

test('manual refresh bypasses stale caches and retries both routes with validation',async()=>{
 const f=fixture(),s=f.open(false),get=f.http.request,urls=[],jobs=[];
 f.http.request=async(url,options)=>{
   urls.push(url);
   return urls.length===1?{ok:false,status:503}:get(url,options);
 };
 f.dl.enqueue=o=>{jobs.push(o);return {done:jobs.length===1?Promise.reject(Error('offline')):Promise.resolve()}};
 await s.refresh(true);
 assert.match(urls[0],/check=/);assert.match(urls[1],/api.github.com/);
 assert.equal(jobs.length,2);assert.notEqual(jobs[0].destination,jobs[1].destination);
 for(const job of jobs){assert.equal(job.sha256,f.id);assert.equal(job.expectedBytes,f.m.bytes);}
 assert.equal(s.load().games.length,3500);
 f.http.request=async()=>({ok:false,status:404});
 assert.match(await s.refresh(true),/manifest HTTP 404/);
 assert.equal(s.load().games.length,3500);
});
