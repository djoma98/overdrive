import {contentKind,needsReview} from './content-groups.js';
import {sameRelease} from '../state/release-sets.js';
import {compareVersions} from '../state/installed-games.js';
import {sourceSize} from './source-size.js';

const names={full:'Base game',update:'Update',dlc:'DLC',backport:'Backport',fix:'Fix'};
const version=r=>r.version || /\bv?(\d+(?:\.\d+){1,3})\b/i.exec((r.label||'').replace(/\d+\.\d+\s*[kmgt]i?b/ig,''))?.[1] || '';
function region(r){
  const token=/\b(EUR?|USA?|JPN?|ASIA|AS|UK)\b/i.exec(r.label||'')?.[1].toUpperCase();
  return ({EU:'EUR',UK:'EUR',US:'USA',JP:'JPN',AS:'ASIA'})[token]||token;
}
const title=r=>r.titleId || /(?:PPSA|CUSA)\d{5}/i.exec(r.bbFilename||r.filename||'')?.[0].toUpperCase();
export function kind(r){
  const group=contentKind(r);
  if(group==='dlc'||group==='backport')return group;
  if(['patch','update'].includes(r.category)||(/\b(update|patch)\b/i.test(r.label||'')&&!/\b(base|game|full)\b/i.test(r.label)))return 'update';
  return group;
}
function dlcKey(r){
  if(r.addonId||r.dlcId)return r.addonId||r.dlcId;
  const s=(r.label||'').toLowerCase().replace(/\s*[-·|]\s*[^·|]*$/,(tail)=>{
    const host=tail.replace(/[^a-z0-9]/g,'');
    return host && (String(r.provider).toLowerCase().replace(/[^a-z0-9]/g,'').startsWith(host)||/^(viki|direct|mirror|akira|1fichier)$/.test(host))?'':tail;
  });
  // Ignore packaging, uploader signatures and mirror names, preserving named add-ons.
  return s.replace(/\(pw:[^)]*\)|@[\w.-]+|\b(?:version\s*\d+|v\d+(?:\.\d+)*|f?pkg|only|zstd|duplex|ak(irabox|ira)|viki(ngfile)?|rootz|onefile|filek(eeper)?|multihost|mocha|vault|datavaults|datanodes|gofile|buzzheavier|mediafire|1fichier)\b/gi,' ')
    .replace(/[()[\]+/–]/g,' ').replace(/\b(?:dlcs?|eur|usa|jpn|asia|v?\d+\.xx|v\d+(?:\.\d+)+|\d+(?:\.\d+)?\s*[kmgt]i?b)\b/gi,'').replace(/[-·|\s]+/g,' ').trim()||'pack';
}
export function conflicts(r,base){
  if(!base)return '';
  if(title(r)&&title(base)&&title(r)!==title(base))return 'Different title ID';
  if(region(r)&&region(base)&&region(r)!==region(base))return 'Different region';
  if(r.platform&&base.platform&&r.platform.toLowerCase()!==base.platform.toLowerCase())return 'Different platform';
  const order=compareVersions(version(r),version(base));
  if(kind(r)==='update' && order!==null && order<=0)return 'Update is not newer than the base';
  return '';
}
export function buildRows(releases,prefer,check){
  const groups=new Map();
  for(const r of releases){
    if(needsReview(r,releases))continue;
    const type=kind(r),key=type==='dlc'?'dlc/'+dlcKey(r):type;
    if(!groups.has(key))groups.set(key,[]);
    const list=groups.get(key);
    if(!list.some(x=>sameRelease(x,r)&&Boolean(x.bbAlternate)===Boolean(r.bbAlternate)))list.push(r);
  }
  const rows=[];
  for(const type of Object.keys(names))for(const [key,choices] of groups){
    if(kind(choices[0])!==type)continue;
    const base=rows.find(x=>x.type==='full')?.source;
    const matches=choices.filter(r=>!conflicts(r,base));
    let pool=matches.length?matches:choices;
    if(type==='update'){
      const known=pool.filter(r=>version(r));
      if(known.length){
        const latest=known.reduce((a,b)=>compareVersions(version(b),version(a))>0?b:a);
        pool=known.filter(r=>version(r)===version(latest));
      }
    }
    const source=pool[prefer(pool)]||pool[0];
    const status=check(source,type);
    const bundled=type==='dlc' && /(?:\+|with|incl\w*)\s*(?:all\s+)?dlcs?\b/i.test(base?.label||'');
    const ambiguous=type==='dlc'&&key==='dlc/pack'&&Array.from(groups.keys()).some(k=>k.startsWith('dlc/')&&k!==key);
    const enabled=!ambiguous&&!status&&!bundled&&!conflicts(source,base)&&['full','update','dlc'].includes(type);
    rows.push({key,type,label:names[type],choices,source,enabled,status,ambiguous});
  }
  return rows;
}
export function replace(rows,key,source,check){
  return rows.map(row=>{
    if(row.key!==key||!row.choices.includes(source))return row;
    const status=check(source,row.type);
    return {...row,source,status,enabled:row.enabled&&!status};
  });
}
export function summary(rows,details={}){
  const chosen=rows.filter(r=>r.enabled);
  let bytes=0,unknown=0;
  for(const row of chosen){
    const size=sourceSize(row.source,0,null,details[row.source.id]).bytes;
    if(size)bytes+=size;else unknown++;
  }
  return {chosen,bytes,unknown};
}
export async function submitBatch(queue,game,rows,root,options,onAccepted){
  const accepted=[];
  for(const row of rows){
    const release=row.source;
    if(accepted.some(other=>sameRelease(other,release)))throw Error('Duplicate source selected.');
    const enqueue=queue.enqueueConfirmed||queue.enqueue;
    const id=await enqueue.call(queue,{id:game.id,title:game.title,titleId:game.titleId},release,root,options(row));
    if(id!==game.id+'/'+release.id)throw Error('Queue confirmation missing. Check Downloads before retrying.');
    accepted.push(release);
    onAccepted(row);
  }
}
export {version};
