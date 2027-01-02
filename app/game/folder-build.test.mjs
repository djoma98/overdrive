import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {contentGroups,contentKind} from './content-groups.js';
import {openPairingStatus} from '../ui/console-pairing.js';
import {createUpdater} from '../state/updater.js';

test('content grouping preserves original source indexes',()=>{
  const items=['Update','Game + DLC','DLC','Backport','Unlock','Fix','Base','DLCs'].map((label,index)=>({release:{label},index}));
  const result=contentGroups([{group:'browser',items},{group:'unavailable',items}]);
  assert.deepEqual(result.map(s=>s.group),['full','dlc','backport','fix']);
  assert.deepEqual(result.map(s=>s.items.map(i=>i.index)),[[1,6],[2,7],[3,4],[0,5]]);
  assert.equal(contentKind({category:'backport'}),'backport');
  assert.equal(contentKind({category:'dlc'}),'dlc');
  assert.equal(contentKind({label:'Base + Update'}),'full');
});
test('PS5 opens the console status URL only for a valid current code',()=>{
  let seen=[];
  const linking={openURL:url=>{seen.push(url);return true}};
  const approvalUrl='https://overdriveps5.dev/connect/approve#'+'b'.repeat(43);
  const code={approvalUrl,expires:50};
  assert.equal(openPairingStatus(code,linking,20),'');
  assert.ok(openPairingStatus(code,linking,50));
  for(const bad of [null,'http://overdriveps5.dev',approvalUrl+'?x',approvalUrl.replace('.dev','.dev.example')])
    assert.ok(openPairingStatus({...code,approvalUrl:bad},linking,1));
  assert.deepEqual(seen,[approvalUrl]);
  assert.ok(openPairingStatus(code,{openURL(){throw Error()}},1));
});
const asset={name:'Overdrive.zip',browser_download_url:'https://github.com/djoma98/overdrive/releases/download/v1.2.7/Overdrive.zip',digest:'sha256:'+'a'.repeat(64),size:100};
const release={tag_name:'v1.2.7',assets:[asset]};
function setup({offer=release,invalid=false,interrupt=false}={}){
  const paths=new Map([['/app/eboot.bin','old']]);
  const mkdir=p=>paths.set(p,null);
  mkdir('/app');
  const rename=(src,dst)=>{
    if(interrupt && dst==='/app/overdrive-service.elf' && src.startsWith('/work/1')) throw Error('interrupted');
    for(const [k,v] of [...paths]) if(k===src||k.startsWith(src+'/')){paths.delete(k);paths.set(dst+k.slice(src.length),v);}
  };
  const filesystem={mkdir,rename,chmod(){},readFile:p=>paths.get(p),exists:p=>paths.has(p),
    readDir:p=>[...paths].filter(([k])=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(([k,v])=>({name:k.slice(p.length+1),isDirectory:v===null})),
    removeAsync:async p=>{for(const k of paths.keys())if(k===p||k.startsWith(p+'/'))paths.delete(k)}};
  const updater=createUpdater({http:{request:async()=>({ok:true,json:async()=>offer})},fs:filesystem,asset:'Overdrive.zip',feeds:[{name:'fork',url:'test'}],version:'1.2.6',workDir:'/work',installDir:'/app',
    downloads:{enqueue:args=>{assert.equal(args.sha256,'a'.repeat(64));return {subscribe:()=>()=>{},done:Promise.resolve()}}},
    archives:{extract({destination}){
      const dir=destination+'/PPSA99059';
      mkdir(destination);mkdir(dir);mkdir(dir+'/sce_sys');
      paths.set(dir+'/eboot.bin','new');paths.set(dir+'/sce_sys/param.json',JSON.stringify({titleId:invalid?'other':'PPSA99059'}));
      paths.set(dir+'/folder-version.txt','1.2.7');paths.set(dir+'/overdrive-service.elf','service');paths.set(dir+'/overdrive-service.receipt.json','{}');
      return {done:Promise.resolve()};
    }}});
  return {updater,paths};
}
test('fork feed rejects unrelated builds and incomplete metadata',async()=>{
  for(const offer of [{...release,prerelease:true},{...release,tag_name:'v1.2.6'},{...release,assets:[]},
    ...[{digest:null},{size:0},{name:'update.zip'},{browser_download_url:'https://example.com/Overdrive.zip'}].map(x=>({...release,assets:[{...asset,...x}]}))])
    assert.equal(await setup({offer}).updater.check(),null);
});
test('valid folder installation checks SHA, swaps files and requests relaunch',async()=>{
  const {updater,paths}=setup();
  assert.deepEqual(await updater.install(await updater.check()),{relaunch:true});
  assert.equal(paths.get('/app/eboot.bin'),'new');
});
test('wrong title and failed swaps leave old executable intact',async()=>{
  for(const options of [{invalid:true},{interrupt:true}]){
    const {updater,paths}=setup(options);
    await assert.rejects(updater.install(await updater.check()),options.invalid?/incomplete/:/interrupted/);
    assert.equal(paths.get('/app/eboot.bin'),'old');
  }
});
test('workflow stages a single app folder with the service',()=>{
  const workflow=fs.readFileSync(new URL('../../.github/workflows/build.yml',import.meta.url),'utf8');
  assert.match(workflow,/--with-service/);assert.match(workflow,/path: stage\//);
  assert.match(workflow,/make-exfat\.sh stage\/PPSA9905[89]/);
  assert.match(workflow,/path: Overdrive(?:-Lab)?\.exfat/);
  assert.doesNotMatch(workflow,/update\.zip/);
});
