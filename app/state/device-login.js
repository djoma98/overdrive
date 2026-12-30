// Public device application only. The build script substitutes its public identifier.
const CLIENT = 'fIzw9uIC4UbEz1Bq_cO7vQ';
const BASE = 'https://debrid-link.com/api/oauth/';
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
export class Expired extends Error {}

function cancelled(signal) {
  if (signal?.aborted) throw Object.assign(new Error('Cancelled.'), {name:'AbortError'});
}

async function post(http, path, fields, signal, clientId) {
  cancelled(signal);
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(clientId) || clientId.startsWith('__DL_'))
    throw new Error('Configure a public Debrid-Link app ID or enter your API key.');
  const params = {client_id:clientId,...fields};
  const body = Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  try {
    const res = await http.request(BASE + path, {method:'POST', signal, followRedirects:false,
      maxBytes:65536, headers:{'Content-Type':'application/x-www-form-urlencoded'}, body});
    const data = JSON.parse(await res.text());
    if (res.status >= 200 && res.status < 300 || res.status >= 400 && res.status < 500 && data?.error)
      return data;
  } catch (e) {
    if (e.name === 'AbortError') throw e;
  }
  cancelled(signal);
  throw new Error('Debrid-Link did not answer. Check the network and try again.');
}

function tokens(reply, previous = '') {
  if (!reply?.access_token || reply.error || typeof reply.access_token !== 'string')
    throw new Error('Debrid-Link authorization failed. Pair again or check the public app ID.');
  return {debridlink:reply.access_token, dlRefresh:reply.refresh_token || previous};
}

export function createDeviceLogin({http,service,clientId=CLIENT,now=Date.now,wait=sleep}) {
  if (service !== 'debridlink') throw new Error('Unsupported service.');
  async function start({signal}={}) {
    const r = await post(http,'device/code',{scope:'get.account get.post.delete.downloader get.post.delete.seedbox'},signal,clientId);
    if (!r?.device_code || !/^[a-zA-Z0-9-]{4,24}$/.test(r.user_code || '') || !(r.expires_in > 0))
      throw new Error('Debrid-Link did not issue a PIN. Check the public client ID.');
    const page = 'https://debrid-link.com/device';
    return {page, code:r.user_code, qr:page+'/'+r.user_code, device:r.device_code,
      expiresAt:now()+Number(r.expires_in)*1000, interval:Math.max(1, Number(r.interval)||5)*1000};
  }
  async function approved(session,{signal}={}) {
    let interval=session.interval;
    while (now()<session.expiresAt) {
      cancelled(signal);
      await wait(interval);
      cancelled(signal);
      if (now()>=session.expiresAt) break;
      const r=await post(http,'token',{code:session.device,grant_type:'http://oauth.net/grant_type/device/1.0'},signal,clientId);
      if (r.error==='authorization_pending') continue;
      if (r.error==='slow_down') { interval+=5000; continue; }
      if (r.error==='expired_token') break;
      if (r.error==='access_denied') throw new Error('Debrid-Link pairing was declined.');
      cancelled(signal);
      return tokens(r);
    }
    throw new Expired('The pairing code expired.');
  }
  return {start,approved};
}

export async function accountOf({http,key,signal}) {
  try {
    const res=await http.request('https://debrid-link.com/api/v2/account/infos',
      {signal,followRedirects:false,maxBytes:65536,headers:{Authorization:'Bearer '+key}});
    const {success,value}=JSON.parse(await res.text());
    if (success && value) return {name:String(value.username||'').slice(0,2)+'***',
      plan:['Free','Premium','Lifetime'][value.accountType]||''};
  } catch {}
  return null;
}

// Coalesce concurrent 401s. Never restore an account that was unlinked while refreshing.
export function tokenRefresher({read,save,clientId=CLIENT}) {
  let pending;
  return async function refresh(http, rejected) {
    const old=read();
    if (!old.dlRefresh || !old.debridlink) throw new Error('Check the Debrid-Link API key or pair again.');
    if (old.debridlink!==rejected) throw new Error('Debrid-Link account changed. Retry the download.');
    if (pending?.key===rejected) return pending.promise;
    const promise=(async()=>{
      const r=await post(http,'token',{grant_type:'refresh_token',refresh_token:old.dlRefresh},undefined,clientId);
      const next=tokens(r,old.dlRefresh);
      const current=read();
      if (current.debridlink!==rejected || current.dlRefresh!==old.dlRefresh) throw new Error('Debrid-Link account changed.');
      save(next);
      return next.debridlink;
    })();
    pending={key:rejected,promise};
    try {return await promise;} finally { if (pending?.promise===promise) pending=null; }
  };
}
