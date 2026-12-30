import test from 'node:test';
import assert from 'node:assert/strict';
import { createNameLookup, inspectSource } from './source-filename.js';
import { byteCount, measuredBytes, pageBytes, sourceDetail, sourceSize, textBytes } from './source-size.js';
import { focusStyle } from '../ui/focus-geometry.js';

const row = Object.freeze({id:'a',titleId:'PPSA24096',url:'https://vikingfile.com/f/AbCd123456',sizeBytes:43432856781});
test('public file data wins over repeated catalog sizes, transfer wins over both', async()=>{
  let calls=0;
  const lookup=createNameLookup({request:async()=>{calls++;return {ok:true,json:async()=>[
    {hash:'AbCd123457',size:700,name:'Other.pkg'}, {hash:'AbCd123456',size:'22800000000',name:'Test.pkg'}
  ]}}});
  const ids=['AbCd123456','AbCd123457','invalid'];
  const results=await lookup.metadata(ids);
  assert.equal(results.size,2);
  const api=results.get(inspectSource(row).hash);
  assert.deepEqual(sourceSize(row,0,api),{bytes:22800000000,exact:true});
  assert.equal(sourceSize(row,0,results.get(ids[1])).bytes,700);
  assert.equal(sourceSize(row,999,api).bytes,999);
  assert.equal((await lookup.names(ids)).get(ids[0]),'Test.pkg');
  assert.equal(calls,1);
  assert.deepEqual(sourceSize(row,0),{bytes:43432856781,exact:false});
});
test('matching transfers only, including remembered size during extraction',()=>{
  const job={release:{...row},state:'paused',written:123,total:456};
  assert.equal(measuredBytes(row,[job]),456);
  for(const change of [{id:'b'},{titleId:'PPSA11111'},{url:'other'},{parts:[{}]}])
    assert.equal(measuredBytes({...row,...change},[job]),0);
  for(const change of [{requestedId:'b'},{phase:'extracting'},{written:0},{state:'failed'},{state:'queued'}])
    assert.equal(measuredBytes(row,[{...job,...change}]),0);
  assert.equal(measuredBytes(row,[{...job,phase:'extracting',fileTransferBytes:777}]),777);
});
test('first part cannot stand in for an entire set',()=>{
  const set={parts:[{},{}]};
  assert.deepEqual(sourceSize(set,0,{bytes:111},{approx:234}),{bytes:0,exact:false});
  assert.deepEqual(sourceSize(set,567),{bytes:567,exact:true});
});
test('page fields, rounded values and unit conversion',()=>{
  for(const html of ['<h1>Name</h1><p>1.5 GB</p>', '<meta name="description" content="Size 1,5 GB">',
    '<span class="size">1.5&nbsp;GB</span>', 'File size: 1.5 GB','data-scan-size="1.5 GB"'])
    assert.deepEqual(pageBytes(html),{approx:1500000000});
  assert.deepEqual(pageBytes('data-scan-size="22800000000"'),{bytes:22800000000});
  assert.deepEqual(pageBytes('Download at 1 MB/s'),{});
  assert.equal(textBytes('2 GiB'),2147483648);
  assert.equal(textBytes('600 B'),600);
  assert.equal(sourceDetail('ZSTD · v01 · 20.43 GB · v01',456),'ZSTD · v01');
  for(const bad of [1.5,0,-1,Infinity,NaN,{},'1e4',true,'9007199254740992']) assert.equal(byteCount(bad),0);
});
test('public JSON metadata and page fallbacks are cached per URL',async()=>{
  let calls=0;
  const lookup=createNameLookup({request:async url=>{calls++;return {ok:true,json:async()=>url.includes('mocha')?
    {share:{fileSize:'500'}}:{data:{file:{size:700}}},text:async()=>'<span class="file-size">42 MB</span>'}}});
  for(const [url,expected] of [['mocha.my/share/abcdef',500],['blinkupload.com/f/abcdefgh',700],
    ['filekeeper.net/f/example',42000000],['buzzheavier.com/abcd',42000000],['akirabox.com/test',42000000]]){
    const info=inspectSource({url:'https://'+url});
    const [a,b]=await Promise.all([lookup.pageInfo(info),lookup.pageInfo(info)]);
    assert.equal(a,b);
    assert.equal(sourceSize(row,0,null,a).bytes,expected);
  }
  assert.equal(calls,5);
});
test('host failure preserves the catalog estimate',async()=>{
  const lookup=createNameLookup({request:async()=>{throw Error('offline')}});
  const info=inspectSource(row);
  assert.equal((await lookup.metadata([info.hash])).get(info.hash),null);
  assert.equal(await lookup.pageInfo(info),null);
});
test('inset strokes stay concentric across controls, including 60px nav pills',()=>{
  for(const r of [3,6,8,9,12,18,24,30,14999]){
    const s=focusStyle(r);
    assert.deepEqual([s.top,s.bottom,s.left,s.right],[2,2,2,2]);
    assert.equal(s.borderRadius+s.left,r);
    assert.equal(s.borderWidth,3);
  }
  assert.equal(focusStyle(30).borderRadius*2,56);
});
