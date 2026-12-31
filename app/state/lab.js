// Local summaries only. Never persist download URLs, credentials or job IDs.
export function host(provider) {
  return /^[a-z0-9][a-z0-9 ._-]{0,48}$/i.test(provider || '') ? provider.toLowerCase().replace(/^www\./,'') : '';
}
export function observe(save, now=Date.now) {
  const active=new Map();
  return jobs=>{
    const live=new Set();
    for(const j of jobs) {
      live.add(j.id);
      const previous=active.get(j.id), time=now(), bytes=Number(j.written)||0;
      const part=j.parts?.[j.partIndex] || j;
      const route=part.viaTorbox?'torbox':part.viaDebridLink?'debridlink':'off';
      const source=j.release?.parts?.[j.partIndex]?.sources?.[part.sourceIndex||0] || j.release;
      const name=host(source?.provider);
      if(!name) {active.delete(j.id);continue;}
      const key=route+'/'+name;
      if(j.state==='downloading') {
        if(!previous || previous.key!==key || previous.bytes>bytes)
          active.set(j.id,{key,time,bytes});
        continue;
      }
      if(!previous || j.state==='verifying') continue;
      active.delete(j.id);
      const ok=['downloaded','extracting','installed','installer-required','installing','completed'].includes(j.state);
      if(!ok && j.state!=='failed')continue;
      const ms=time-previous.time, delta=bytes-previous.bytes;
      save(previous.key,ok,ok && ms>=1500 && delta>0 ? delta/1000/ms : 0);
    }
    for(const id of active.keys()) if(!live.has(id))active.delete(id);
  };
}
export function record(stats,key,ok,speed) {
  const row=stats[key]||{ok:0,n:0,speed:0};
  row.n++;if(ok)row.ok++;
  if(speed>0 && Number.isFinite(speed))row.speed=row.speed?row.speed*.7+speed*.3:speed;
  delete stats[key];stats[key]=row;
  const keys=Object.keys(stats);
  if(keys.length>128)delete stats[keys[0]];
}
export function score(row) {
  if(!row || row.n<2)return 0;
  return (0.5-row.ok/row.n)*10 - Math.min(1,row.speed/100);
}
export function sessions(log) {
  const rows=[], active=new Map();
  let incomplete=0,last='';
  for(const line of log.split('\n')) {
    const m=line.match(/^\[(\d\d):(\d\d):(\d\d)\]\s+\[GAME\] (started|finalizing stopped application): ((?:PPSA|CUSA)\d{5}) pid=(\d+)/);
    if(!m)continue;
    const [,h,min,s,event,id,pid]=m;
    if(['PPSA99058','PPSA99059'].includes(id))continue;
    const t=h*3600+min*60+Number(s),key=id+'/'+pid;
    if(event==='started') {
      incomplete+=active.size;active.clear();active.set(key,t);
      last=id+' started at '+h+':'+min+':'+s;
    } else {
      last=id+' stopped at '+h+':'+min+':'+s;
      const start=active.get(key);
      active.delete(key);
      if(start==null){incomplete++;continue;}
      const seconds=(t-start+86400)%86400;
      if(seconds>18*3600 || !seconds)incomplete++;
      else rows.push({id,seconds});
    }
  }
  return {rows,incomplete:incomplete+active.size,last};
}
export function plan(free,reserved,target,selected) {
  if(free==null || !Number.isFinite(free) || !Number.isFinite(reserved))return null;
  const left=free+selected-reserved;
  return {left,short:Math.max(0,target-left)};
}
export function light(jobs) {
  const colors={extracting:'#b063ff',installing:'#b063ff',downloading:'#1d92ff',failed:'#ff324d',paused:'#ff962e'};
  return colors[Object.keys(colors).find(state=>jobs.some(j=>j.state===state))];
}
let lookup=()=>null;
export function setLookup(fn){lookup=fn;}
export function performanceRank(r){return score(lookup(r)?.row);}
export function performanceLabel(r){
  const data=lookup(r);
  if(!data)return '';
  const {route,row}=data;
  return route+' '+row.ok+'/'+row.n+(row.speed?' · '+row.speed.toFixed(1)+' MB/s':'');
}
