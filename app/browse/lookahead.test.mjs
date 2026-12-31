import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLookahead} from './lookahead.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('focus lookahead limits work and discards stale rows on reversal and exit',async()=>{
  let timer, starts=0;
  const clock={setTimeout(f,delay){assert.equal(delay,45);timer=f;starts++;},clearTimeout(){timer=null},now:()=>1};
  const items=Array.from({length:36},(_,i)=>String(i));
  const calls=[],done=[];
  const ahead=makeLookahead(6,i=>i,i=>new Promise(r=>{calls.push(i);done.push(r)}),clock);
  ahead.focus(items,6);ahead.focus(items,7);
  assert.equal(starts,1);timer();await flush();
  assert.deepEqual(calls,['18','19']);
  ahead.focus(items,15);ahead.focus(items,8);timer();
  done.shift()();await flush();assert.deepEqual(calls,['18','19','0']);
  ahead.cancel();done.forEach(f=>f());await flush();assert.equal(calls.length,3);
});
