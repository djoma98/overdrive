import test from 'node:test';
import assert from 'node:assert/strict';
import {createDebridLink} from './debridlink.js';
const url='https://dl110-4.debrid.link/dl/example';
const page='https://example.org/demo';
const web={id:'f38',name:'demo.zip',downloadUrl:url,size:888};
const torrent={id:'a02',name:'demo',files:[{id:'a02-1',name:'dir/demo.zip',size:500,downloadPercent:100,downloadUrl:url}]};
function mock(...responses){
 const calls=[];
 const http={async request(path,options){
   calls.push({path,...options});
   const value=responses.shift();
   return {status:value?.error?401:200,text:async()=>JSON.stringify(value?.error?value:{success:true,value})};
 }};
 return {calls,http,...createDebridLink({http,key:'private',wait:async()=>{}})};
}
test('web links are sent as JSON, errors cannot echo credentials and estimated sizes are ignored',async()=>{
 const x=mock(web,{...web,downloadUrl:'https://baddebrid.link/a'},{error:'private'});
 const file=await x.prepare(page);
 assert.equal(file.sizeBytes,0);
 assert.equal(file.url,url);
 assert.ok(!file.reference.includes('private'));
 assert.equal(x.calls[0].headers.Authorization,'Bearer private');
 assert.equal(x.calls[0].followRedirects,false);
 assert.deepEqual(JSON.parse(x.calls[0].body),{url:page});
 await assert.rejects(x.prepare(page),/secure/);
 await assert.rejects(x.prepare(page),e=>!e.message.includes('private'));
});
test('magnet waits for a complete file and cloud lists support both kinds',async()=>{
 const x=mock({id:'a02'},[torrent],[web],[torrent],[torrent],[torrent]);
 const file=await x.prepare('magnet:?xt=urn:btih:'+'a'.repeat(40));
 assert.equal(file.filename,'demo.zip');
 assert.equal(file.sizeBytes,500);
 assert.ok(x.calls[0].path.endsWith('/seedbox/add'));
 const items=await x.cloud();
 assert.equal(items.length,2);
 const files=await x.cloudFiles(items[1]);
 assert.equal(await x.link(items[1],files[0]),url);
});
test('expired web links are regenerated, cancellation and failures stay bounded',async()=>{
 const x=mock([{...web,url:page,expired:true}],web,[web,web]);
 assert.equal(await x.link({kind:'web',id:web.id},web),url);
 await assert.rejects(x.prepare(page),/individual/);
 await assert.rejects(x.prepare(page,{signal:{aborted:true}}),{name:'AbortError'});
 assert.equal(x.calls.length,3);
});
test('refresh retries once on rejection and sends new token',async()=>{
 const x=mock({error:'badToken'},web);
 const client=createDebridLink({http:x.http,key:'old',refresh:async()=> 'new'});
 await client.prepare(page);
 assert.equal(x.calls[1].headers.Authorization,'Bearer new');
});
