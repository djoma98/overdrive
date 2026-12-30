import { linkInput, fileName } from './link-download.js';
import { webURL } from './download-sources.js';
import { identifier, cloudURL } from './debridlink-cloud.js';

const API='https://debrid-link.com/api/v2/';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const pathOf=kind=>kind==='torrent'?'seedbox':'downloader';
function cancelled(signal) {
  if (signal?.aborted) throw Object.assign(new Error('Cancelled.'),{name:'AbortError'});
}
function reason(code,status) {
  if (status===401 || code==='badToken') return 'Pair Debrid-Link again or check your API key.';
  if (status===429 || /limit|quota|tooMany/i.test(code)) return 'Debrid-Link limit reached. Try again later.';
  if (/tooBig|tooLarge/i.test(code)) return 'File size too big for Debrid-Link.';
  if (/premium/i.test(code)) return 'Debrid-Link needs a paid plan for this host.';
  if (/already|duplicate/i.test(code)) return 'Already added. Check your Debrid-Link files.';
  if (/host|link|url/i.test(code)) return 'Debrid-Link cannot use this host or link.';
  return 'Debrid-Link could not fetch it (HTTP '+status+').';
}
function validate(url) {
  const {host}=webURL(url);
  if (!/^https:\/\//i.test(url) || !/(^|\.)(debrid\.link|debrid-link\.(com|fr))$/.test(host))
    throw new Error('Expected a secure Debrid-Link download. Check HTTPS in your account.');
  return url;
}
const nameOf=row=>fileName(String(row.name||'').split('/').pop()) || 'download';
const sizeOf=row=>Number.isSafeInteger(row.size)&&row.size>0?row.size:0;
const ready=file=>file && Number(file.downloadPercent)===100 && !!file.downloadUrl;
function filesOf(kind,row) {
  return kind==='torrent' ? (row.files||[]).filter(ready) : [row];
}
export function createDebridLink({http,key,refresh,wait=sleep,now=Date.now,timeoutMs=1800000}) {
  if (!key || /[\s\x00-\x1f]/.test(key)) throw new Error('Enter your Debrid-Link API key.');
  async function call(path,signal,data,retry=true) {
    cancelled(signal);
    let response,body;
    try {
      response=await http.request(API+path,{signal,maxBytes:4194304,followRedirects:false,
        method:data?'POST':'GET',headers:{Authorization:'Bearer '+key,...(data?{'Content-Type':'application/json'}:{})},
        ...(data?{body:JSON.stringify(data)}:{})});
      try {body=JSON.parse(await response.text());} catch {}
    } catch (error) {
      cancelled(signal);
      if (error.name==='AbortError') throw error;
      throw new Error('Debrid-Link connection failed. Check your network and retry.');
    }
    cancelled(signal);
    if (retry && refresh && (response.status===401 || body?.error==='badToken')) {
      key=await refresh(http,key);
      return call(path,signal,data,false);
    }
    if (response.status<200 || response.status>=300 || body?.success!==true || body.value==null)
      throw Object.assign(new Error(reason(body?.error,response.status)),{temporary:response.status>=500});
    return body;
  }
  async function find(kind,id,signal) {
    const {value}=await call(pathOf(kind)+'/list?ids='+identifier(id),signal);
    const row=value.find(r=>r.id===id);
    if (!row) throw new Error('This item is no longer in Debrid-Link.');
    return row;
  }
  async function prepare(input,{signal,onProgress}={}) {
    const parsed=linkInput(input);
    const kind=parsed.kind==='magnet'||/\.torrent(?:[?#]|$)/i.test(parsed.value)?'torrent':'web';
    let {value:row}=await call(pathOf(kind)+'/add',signal,{url:parsed.value});
    if (Array.isArray(row)) {
      if(row.length!==1) throw new Error('Open Debrid-Link files to choose an individual file.');
      row=row[0];
    }
    const id=identifier(row.id),until=now()+timeoutMs;
    let misses=0;
    for (;;) {
      cancelled(signal);
      if (kind==='web' && !row.isProcessing && row.downloadUrl && !row.expired)
        return {url:validate(row.downloadUrl),filename:nameOf(row),sizeBytes:0,reference:cloudURL({kind,id},row)};
      if (kind==='torrent' && row.files?.length) {
        const file=row.files.reduce((a,b)=>sizeOf(a)>=sizeOf(b)?a:b);
        if (ready(file)) return {url:validate(file.downloadUrl),filename:nameOf(file),sizeBytes:sizeOf(file),reference:cloudURL({kind,id},file)};
      }
      if (now()>=until) throw new Error('Still preparing. Check Debrid-Link files later.');
      onProgress?.({progress:Math.min(1,Math.max(0,Number(row.downloadPercent)||0)/100)});
      await wait(5000);
      try {row=await find(kind,id,signal);misses=0;}
      catch(error) {if(!error.temporary || ++misses>5) throw error;}
    }
  }
  async function list(kind,signal) {
    const rows=[];
    let page=0;
    for (let n=0;n<10;n++) {
      const {value,pagination}=await call(pathOf(kind)+'/list?page='+page+'&perPage=50',signal);
      for (const row of value) {
        if (kind==='torrent' ? !filesOf(kind,row).length : row.isProcessing || !(row.downloadUrl||row.expired&&row.url)) continue;
        rows.push({kind,id:identifier(row.id),name:nameOf(row),sizeBytes:Number(row.totalSize)||sizeOf(row),added:Number(row.created)||0});
      }
      if (!Number.isInteger(pagination?.next) || pagination.next<=page) break;
      page=pagination.next;
    }
    return rows;
  }
  async function cloud({signal}={}) {
    const rows=[];
    let failed;
    for(const kind of ['web','torrent']) {
      try {rows.push(...await list(kind,signal));}
      catch(e) {if(e.name==='AbortError') throw e; failed=e;}
    }
    if (!rows.length && failed) throw failed;
    return rows.sort((a,b)=>b.added-a.added);
  }
  async function cloudFiles({kind,id},{signal}={}) {
    return filesOf(kind,await find(kind,id,signal)).map(f=>({id:identifier(f.id),name:nameOf(f),sizeBytes:kind==='web'?0:sizeOf(f)}));
  }
  async function link({kind,id},file,{signal}={}) {
    const row=await find(kind,id,signal);
    const match=filesOf(kind,row).find(f=>f.id===file.id);
    if(!match) throw new Error('File unavailable in Debrid-Link.');
    if(kind==='web' && row.expired) {
      webURL(row.url);
      return (await prepare(row.url,{signal})).url;
    }
    return validate(match.downloadUrl);
  }
  return {prepare,cloud,cloudFiles,link};
}
