import test from 'node:test';
import assert from 'node:assert/strict';
import {observe,record,score,sessions,plan,light,setLookup,performanceRank,performanceLabel} from './lab.js';
const job={id:'example',release:{provider:'WWW.Sample',url:'https://private'},written:0,state:'downloading'};
test('Only active transfer intervals count, once per terminal outcome',()=>{
  const stats={};let now=0;
  const update=observe((...args)=>record(stats,...args),()=>now);
  const send=(state,written,more={})=>update([{...job,state,written,...more}]);
  send('downloaded',90);send('downloading',100);send('paused',200);
  now=90000;send('downloading',200);
  now+=2000;send('verifying',20000200);send('downloaded',20000200);send('installed',20000200);
  assert.deepEqual(stats,{'off/sample':{ok:1,n:1,speed:10}});
  for(const route of ['viaTorbox','viaDebridLink']){
    send('downloading',0,{[route]:true});send('failed',0);send('failed',0);
  }
  assert.equal(stats['torbox/sample'].n,1);assert.equal(stats['debridlink/sample'].ok,0);
  assert.ok(!JSON.stringify(stats).includes('private'));
});
test('No penalty for cancellation, queue removal or interrupted retry',()=>{
  const update=observe(()=>assert.fail());
  for(const end of ['cancelled','connecting','queued',null]){
    update([job]);update(end?[{...job,state:end}]:[]);update([{...job,state:'failed'}]);
  }
});
test('Ranking needs two samples, favors success, caps history and labels route',()=>{
  const stats={};
  for(let i=0;i<150;i++)record(stats,'off/'+i,true,8);
  assert.equal(Object.keys(stats).length,128);
  const row=stats['off/149'];assert.equal(score(row),0);
  record(stats,'off/149',true,8);
  setLookup(()=>({row,route:'Direct'}));
  assert.ok(performanceRank({})<0);
  assert.match(performanceLabel({}),/Direct 2\/2 · 8.0 MB/);
  assert.ok(score({n:3,ok:0,speed:0})>0);
});
test('Pair only matching game and pid across midnight',()=>{
  const log='[23:59:58]   [GAME] started: PPSA12345 pid=1\n[00:00:05]   [GAME] finalizing stopped application: PPSA12345 pid=1\n[00:00:08]   [GAME] started: PPSA99059 pid=1';
  assert.deepEqual(sessions(log).rows,[{id:'PPSA12345',seconds:7}]);
  assert.equal(sessions(log.replace('pid=1','pid=2')).rows.length,0);
  assert.equal(sessions(log.split('\n')[0]).incomplete,1);
});
test('Planning includes reservations and refuses unknown free space',()=>{
  assert.equal(plan(null,20,30,5),null);
  assert.equal(plan(10,20,30,5).short,35);
  assert.equal(plan(30,10,30,10).short,0);
});
test('Controller prioritizes active transfers over older errors',()=>{
  assert.equal(light([]),undefined);
  assert.equal(light([job,{state:'failed'}]),'#1d92ff');
  assert.equal(light([{state:'paused'}]),'#ff962e');
});
