import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectSource, pageName, createNameLookup} from './source-filename.js';
const json = value=>({ok:true,json:async()=>value});
const vf='https://vikingfile.com/f/AbCd123456';
test('actual catalog names and direct links win, including the first part of a set',()=>{
  assert.equal(inspectSource({fileName:'Demo.pkg',filename:'tmp.binary'}).named,'Demo.pkg');
  assert.equal(inspectSource({url:'https://archive.org/download/item/Hello%20World.pkg?key=private'}).named,'Hello World.pkg');
  assert.equal(inspectSource({url:vf+'#Demo%20One.7z'}).named,'Demo One.7z');
  assert.equal(inspectSource({parts:[{sources:[{filename:'Demo.part01.rar'}]}]}).named,'Demo.part01.rar');
  assert.equal(inspectSource({url:vf,filename:'PPSA24096-game-unknown-r8ae94c4b9338.exfat'}).named,'');
  assert.equal(inspectSource({url:vf,filename:'PPSA24096.exfat'}).lookup,true);
  assert.equal(inspectSource({url:vf,filename:'PPSA24096-bb123.binary'}).named,'');
});
test('only supported public pages are requested',()=>{
  for (const url of ['http://rootz.so/d/foo','https://rootz.so.fake/d/foo','https://rootz.so/a?token=private','https://akirabox.com/a/folder','https://example.org/file'])
    assert.equal(inspectSource({url}).page,'');
});
test('VikingFile matches by hash, batches and caches results',async()=>{
  let calls=0;
  const lookup=createNameLookup({async request(url,o){
    calls++;
    assert.equal(url,'https://vikingfile.com/api/check-file');
    assert.equal(o.method,'POST');
    const ids=new URLSearchParams(o.body).getAll('hash[]');
    assert.ok(ids.length<=100);
    return json(ids.reverse().map(hash=>({hash,name:hash+'.zip',exist:true})));
  }});
  const ids=Array.from({length:101},(_,i)=>String(i).padStart(10,'0'));
  for(let i=0;i<2;i++){
    const result=await lookup.names([...ids,ids[0]]);
    for(const id of ids) assert.equal(result.get(id),id+'.zip');
  }
  assert.equal(calls,2);
});
test('public page fallback and HTML entities',async()=>{
  assert.equal(pageName('<h1 title="A &amp; B.pkg">Link</h1>'),'A & B.pkg');
  assert.equal(pageName('<div data-scan-file="Test.7z"></div>'),'Test.7z');
  assert.equal(pageName('<div id="filename">Public demo.exfat</div>'),'Public demo.exfat');
  assert.equal(pageName('<span class="fs-5 fw-bold">Test.zip</span>'),'Test.zip');
  assert.equal(pageName('<title>Please sign in</title>'),'');
  for(const host of ['akirabox.to','akirabox.com','filekeeper.net','datanodes.to','datanodes.co','datavaults.co','rootz.so','buzzheavier.com','bzzhr.to','1fichier.com','gofile.io','mediafire.com']){
    const info=inspectSource({url:'https://'+host+(host==='1fichier.com'?'/?abc12345':'/sample')});
    const lookup=createNameLookup({async request(){return {ok:true,text:async()=>'<title>Demo &amp; Test.7z - Host</title>'}}});
    assert.equal(await lookup.page(info),'Demo & Test.7z',host);
  }
});
test('public share APIs',async()=>{
  for(const [page,data] of [['mocha.my/share/abc123',{share:{originalName:'Test.rar'}}],['blinkupload.com/f/abcd1234',{data:{file:{originalName:'Test.rar'}}}]]){
    const lookup=createNameLookup({request:async()=>json(data)});
    assert.equal(await lookup.page(inspectSource({url:'https://'+page})),'Test.rar');
  }
});
test('offline hosts and wrong IDs leave the source alone',async()=>{
  const lookup=createNameLookup({request:async()=>{throw Error('offline')}});
  const row=Object.freeze({url:vf,filename:'demo.binary'});
  const info=inspectSource(row);
  assert.equal(await lookup.page(info),'');
  const other=createNameLookup({request:async()=>json([{hash:'aaaaaaaaaa',name:'Other.rar'}])});
  assert.equal((await other.names([info.hash])).get(info.hash),'');
});
