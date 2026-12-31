import test from 'node:test';
import assert from 'node:assert/strict';
import {coverChoices,coverLoader} from './cover-loader.js';
function fixture(key,urls){
  let id=0;
  const tasks=new Map(), values=[];
  const clock={setTimeout(fn){tasks.set(++id,fn);return id},clearTimeout(n){tasks.delete(n)}};
  const stop=coverLoader(key,urls,r=>values.push(r),clock);
  return {stop,tasks,values,get request(){return values.at(-1)},tick(){const [n,f]=tasks.entries().next().value;tasks.delete(n);f()}};
}
test('portrait cards never substitute landscape shots when a poster exists',()=>{
  const hero='https://image.api.playstation.com/a.png?w=1920&thumb=false',cover='https://archive.org/a.png';
  assert.deepEqual(coverChoices({cover,hero,coverFallbacks:[cover,'other']}),['other',cover]);
  assert.deepEqual(coverChoices({cover,hero,square:true}),[cover]);
});
test('a late result cannot overwrite a fallback, and cached successes are tried first',()=>{
  const a=fixture('a',['first','second']),old=a.request;
  a.tick();old.onError();assert.equal(old.onLoad(),undefined);
  assert.equal(a.request.uri,'second');a.request.onLoad();assert.equal(a.tasks.size,0);a.stop();
  const b=fixture('a',['first','second']);assert.equal(b.request.uri,'second');b.stop();
});
test('a detail view success revives an exhausted grid card',()=>{
  const grid=fixture('b',['one']);
  grid.request.onError();assert.equal(grid.request,null);
  const detail=fixture('b',['one']);detail.request.onLoad();
  assert.equal(grid.request.uri,'one');grid.request.onLoad();
  assert.equal(grid.tasks.size,0);grid.stop();detail.stop();
});
test('stalls on the last URL retry with bounded attempts, deferred cards cancel work',()=>{
  const a=fixture('c',['only']);for(let i=0;i<5;i++)a.tick();
  assert.equal(a.tasks.size,0);assert.equal(a.values.filter(Boolean).length,3);a.stop();
  const b=fixture('d',['one']);b.request.onError({nativeEvent:{error:'image registry is full'}});
  b.tick();assert.equal(b.request.uri,'one');b.stop();assert.equal(b.tasks.size,0);
});
test('reacquisition failure after a successful load advances to another poster',()=>{
  const a=fixture('late',['cover','other']),old=a.request;
  old.onLoad();old.onError();
  assert.equal(a.request.uri,'other');
  old.onError();a.request.onLoad();assert.equal(a.tasks.size,0);a.stop();
});
test('manual refresh revives exhausted cards without reloading good ones',async()=>{
  const {refreshCovers}=await import('./cover-loader.js');
  const a=fixture('gone',['only']),b=fixture('good',['good']);
  b.request.onLoad();
  for(let i=0;i<5;i++)a.tick();
  refreshCovers();assert.equal(a.request.uri,'only');assert.equal(b.values.length,1);
  a.stop();b.stop();
});

import {preferredCover} from './cover-loader.js';
test('prefetch remembers a working fallback and ignores stale art',()=>{
 const game={id:'prefetch-test',art:{cover:'first',coverFallbacks:['second']}};
 let current;
 const stop=coverLoader(game.id,coverChoices(game.art),r=>{current=r});
 current.onError();current.onLoad();stop();
 assert.equal(preferredCover(game),'second');
 assert.equal(preferredCover({...game,art:{cover:'new'}}),'new');
});
