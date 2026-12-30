import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {FileSystem} = await import('@ps5-react/core');
let saved;
Object.assign(FileSystem,{mkdir(){},exists:()=>!!saved,readFile:()=>saved,writeFile:(_,value)=>{saved=value;},rename(){}});
const {eligibleDebrid,routeFor,linkedDebrid,activeMode}=await import('./debrid.js');
const {createDebridHosts}=await import('./debrid-hosts.js');
const {createCatalogDebridResolver}=await import('./catalog-debrid.js');
const {setService,setServices,services,reloadServices}=await import('./download-services.js');
const {setDebridMode}=await import('./debrid-mode.js');
const both=['debridlink','torbox'];
const release={url:'https://host.example/test',sizeBytes:50};
test('switching and reloading retains both accounts and unlink clears only the selected account',()=>{
  setServices({debridlink:'DL',dlRefresh:'renew',torbox:'TB'});
  for(const mode of both){
    setDebridMode(mode);
    reloadServices();
    assert.equal(activeMode(),mode);
    assert.deepEqual(linkedDebrid(),both);
    assert.equal(services().dlRefresh,'renew');
  }
  setService('torbox','');
  assert.equal(activeMode(),'ask');
  assert.equal(services().debridlink,'DL');
  setService('torbox','TB');
  setService('debridlink','');
  assert.equal(services().dlRefresh,'');
  assert.equal(services().torbox,'TB');
});
test('both public host lists, per-link size cap, direct and unavailable default',async()=>{
  const calls=[];
  const hosts=createDebridHosts({http:{async request(url){
    calls.push(url);
    const row={domains:['host.example'],status:true};
    return {status:200,text:()=>JSON.stringify(url.includes('torbox')?{data:[row]}:{value:[{...row,per_link_size_limit:60}]})};
  }}});
  assert.deepEqual(await eligibleDebrid(release,both,'off',hosts),[]);
  assert.equal(calls.length,0);
  const choices=await eligibleDebrid(release,both,'ask',hosts);
  assert.deepEqual(choices,both);
  for(const mode of [...both,'ask'])assert.equal(routeFor(choices,mode),mode);
  const large=await eligibleDebrid({...release,sizeBytes:90},both,'debridlink',hosts);
  assert.deepEqual(large,['torbox']);
  assert.equal(routeFor(large,'debridlink'),'ask');
  assert.equal(routeFor([],'torbox'),'none');
  assert.equal(calls.length,2);
  assert.ok(calls.every(url=>!url.includes('host.example')));
});
test('one stalled provider does not block the other',async()=>{
  const lists={check:id=>id==='torbox'?new Promise(()=>{}):{state:'yes'}};
  assert.deepEqual(await eligibleDebrid(release,both,'ask',lists,10),['debridlink']);
});
test('queued cloud references always use their owner even after switching',async()=>{
  const settings={debridlink:'DL',torbox:'TB'};
  const calls=[];
  const clients=Object.fromEntries(both.map(id=>[id,s=>({link(){calls.push(s[id]);return 'https://cdn.example/file';}})]));
  const resolver=createCatalogDebridResolver({clients,getSettings:()=>settings,log(){}});
  for(const id of both){
    const {cloudURL}=await import('./'+id+'-cloud.js');
    const url=cloudURL({kind:'web',id:'10'},{id:'5'});
    await resolver.resolve({url},{debrid:both.find(x=>x!==id)});
    delete settings[id];
    await assert.rejects(resolver.resolve({url}),/not linked/);
  }
  assert.deepEqual(calls,['DL','TB']);
});
