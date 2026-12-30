import assert from 'node:assert/strict';
import test from 'node:test';
import {createDeviceLogin,Expired,tokenRefresher} from './device-login.js';
const clientId='sample-public-id';
const session={user_code:'ABCD-1234',device_code:'dev',expires_in:60,interval:3};
function setup(...responses){
  const calls=[],delays=[];
  let clock=0;
  const http={request:async(url,options)=>{
    calls.push({url,...options});
    const reply=responses.shift();
    return {status:reply.error?400:200,text:async()=>JSON.stringify(reply)};
  }};
  return {calls,delays,http,...createDeviceLogin({http,service:'debridlink',clientId,now:()=>clock,wait:async ms=>{clock+=ms;delays.push(ms);}})};
}
test('device grant, slow down, pending and QR without secret',async()=>{
 const x=setup(session,{error:'authorization_pending'},{error:'slow_down'},{access_token:'yes',refresh_token:'again'});
 const s=await x.start();
 assert.equal(s.qr,'https://debrid-link.com/device/ABCD-1234');
 assert.deepEqual(await x.approved(s),{debridlink:'yes',dlRefresh:'again'});
 assert.deepEqual(x.delays,[3000,3000,8000]);
 assert.ok(x.calls.every(c=>!c.followRedirects&&!c.body.includes('secret')&&c.url.startsWith('https://debrid-link.com/api/oauth/')));
 assert.equal(new URLSearchParams(x.calls[1].body).get('code'),'dev');
});
test('expiration, denial and cancellation stop polling',async()=>{
 const x=setup({...session,expires_in:1});
 await assert.rejects(x.approved(await x.start()),Expired);
 const y=setup(session,{error:'access_denied'});
 await assert.rejects(y.approved(await y.start()),/declined/);
 await assert.rejects(y.start({signal:{aborted:true}}),{name:'AbortError'});
 assert.equal(y.calls.length,2);
});
test('concurrent refresh rotates once and unlink wins',async()=>{
 const x=setup({access_token:'next'},{access_token:'newer'});
 let credentials={debridlink:'old',dlRefresh:'refresh'};
 const refresh=tokenRefresher({read:()=>credentials,save:value=>credentials=value,clientId});
 assert.deepEqual(await Promise.all([refresh(x.http,'old'),refresh(x.http,'old')]),['next','next']);
 assert.equal(x.calls.length,1);
 assert.equal(credentials.dlRefresh,'refresh');
 const result=refresh(x.http,'next');
 credentials={};
 await assert.rejects(result,/changed/);
 assert.deepEqual(credentials,{});
});
