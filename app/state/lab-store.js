import {FileSystem as fs} from '@ps5-react/core';
import {stateDir} from './state-dir.js';
import {observe,record,setLookup,host,sessions} from './lab.js';

export function read(name) {
  try {
    const path=stateDir()+'/'+name+'.json';
    const value=fs.exists(path) && JSON.parse(fs.readFile(path));
    if(value && typeof value==='object' && !Array.isArray(value))return value;
  } catch {}
  return {};
}
export function write(name,data) {
  try{
    const path=stateDir()+'/'+name+'.json';
    fs.mkdir(stateDir(),{recursive:true});
    fs.writeFile(path+'.tmp',JSON.stringify(data));
    fs.rename(path+'.tmp',path);
    return true;
  }catch{return false;}
}
export function measure(queue){
  queue.subscribe(observe((key,ok,speed)=>{
    const stats=read('lab-hosts');
    record(stats,key,ok,speed);
    write('lab-hosts',stats);
  }));
  return queue;
}
let expiry=0;
export function invalidate(){expiry=0;}
export function enableRanking(mode){
  let stats,route;
  setLookup(release=>{
    if(Date.now()>=expiry){
      expiry=Date.now()+2000;
      stats=read('lab-options').rank===false?{}:read('lab-hosts');
      route=mode();
    }
    const name=host(release.provider);
    const row=stats[route+'/'+name];
    return row && {row,route:({off:'Direct',torbox:'TorBox',debridlink:'Debrid-Link'})[route]};
  });
}
export function history(){
  let roots=['shadowmount','shadowmountplus','ShadowMount','ShadowMountPlus','shadowmount+'];
  try{roots=[...fs.readDir('/data').filter(x=>x.isDirectory && /^shadowmount(?:plus|\+)?$/i.test(x.name)).map(x=>x.name),...roots];}catch{}
  for(const dir of new Set(roots)){
    const file='/data/'+dir+'/debug.log';
    let text='',partial=false;
    for(const path of [file+'.1',file]){
      try{
        if(!fs.exists(path))continue;
        if(!(fs.stat(path).size<=2097152)){partial=true;continue;}
        text+='\n'+fs.readFile(path);
      }catch{partial=true;}
    }
    if(text)return {...sessions(text),partial,file};
  }
  return null;
}
