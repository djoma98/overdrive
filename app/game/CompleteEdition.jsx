import React,{useState,useRef,useEffect} from 'react';
import {View,Text,Http,FileSystem,Platform} from '@ps5-react/core';
import {Button2} from '../ui/Button.jsx';
import {SideSheet} from '../ui/SideSheet.jsx';
import {SourcePicker} from './SourcePicker.jsx';
import {buildRows,replace,summary,conflicts,submitBatch,version} from './edition.js';
import {preferredRelease,sourceSections} from './sources.js';
import {inspectSource,createNameLookup} from './source-filename.js';
import {sourceSize} from './source-size.js';
import {formatBytes} from '../state/size.js';
import {downloadQueue,freeBytes,driveName} from '../state/downloads.js';
import {BUSY,COMPLETE} from '../state/download-queue.js';
import {sameRelease} from '../state/release-sets.js';
import {installedAppsOn,installCheck} from '../state/installed-games.js';
import {activeMode,linkedDebrid,eligibleDebrid} from '../state/debrid.js';
import {DEBRID_NAMES} from '../state/debrid-hosts.js';
import {pkgMode} from '../state/pkg-mode.js';
import {spaceNeeded} from './releases.js';
import {stillNeeded,MARGIN2} from '../state/space.js';
import {useNavActions} from '../state/nav.jsx';

const lookup=createNameLookup(Http);
const apps=installedAppsOn(Platform.OS,FileSystem);
const routeName=id=>DEBRID_NAMES[id]||'Direct';
const cycle=(list,v)=>list[(list.indexOf(v)+1)%list.length];
function Note({children,warn=false,strong=false}){
  return <Text style={{fontFamily:'Inter-Regular',fontSize:strong?24:20,lineHeight:strong?32:28,color:warn?'#ffc980':strong?'#ffffff':'#bdc7d7'}}>{children}</Text>;
}
function reason(game,jobs,r,type){
  if(jobs.some(j=>j.gameId===game.id && (j.requestedId===r.id || j.release && sameRelease(j.release,r))))return 'Already in Downloads';
  if(type!=='full'&&type!=='update')return '';
  const status=installCheck(apps,game,r);
  return status.state==='same'?'Installed version is current or newer':status.state==='unknown'?'Installed · version unknown':'';
}
function reserve(root,jobs,chosen,meta){
  const free=freeBytes(root);
  const held=jobs.filter(j=>j.root===root&&(BUSY.includes(j.state)||j.state==='paused')).reduce((n,j)=>n+stillNeeded(j),0);
  const need=chosen.reduce((n,{source:r})=>n+spaceNeeded({...r,sizeBytes:sourceSize(r,0,null,meta[r.id]).bytes},root),0);
  return {need,short:free==null?null:Math.max(0,held+need+MARGIN2-free)};
}
export function CompleteEdition({game,root,onClose}){
  const queue=downloadQueue(),{focusLater}=useNavActions();
  const check=(r,t)=>reason(game,queue.snapshot(),r,t);
  const [rows,setRows]=useState(()=>buildRows(sourceSections(game.releases).filter(x=>x.group!=='unavailable').flatMap(x=>x.items.map(i=>i.release)),preferredRelease,check));
  const [picker,setPicker]=useState(null),[meta,setMeta]=useState({});
  const [routes]=useState(()=>['none',...linkedDebrid()]);
  const [route,setRoute]=useState(()=>routes.includes(activeMode())?activeMode():'none');
  const [stream,setStream]=useState(()=>pkgMode()==='console'?'console':'here');
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
  const lock=useRef(false);
  const ids=JSON.stringify(rows.map(x=>x.source.id));
  useEffect(()=>{
    let active=true;
    const items=rows.map(x=>[x.source.id,inspectSource(x.source)]);
    async function load(){
      const hashes=items.map(([,info])=>info.hash).filter(Boolean);
      const data=hashes.length?await lookup.metadata(hashes).catch(()=>new Map()):new Map();
      if(!active)return;
      setMeta(old=>({...old,...Object.fromEntries(items.filter(([,info])=>data.has(info.hash)).map(([id,info])=>[id,data.get(info.hash)]))}));
      const todo=items.filter(([,info])=>info.page&&!data.get(info.hash)?.name);
      async function worker(){
        while(active&&todo.length){
          const [id,info]=todo.shift(),info2=await lookup.pageInfo(info).catch(()=>null);
          if(active&&info2)setMeta(old=>({...old,[id]:{...info2,...old[id]}}));
        }
      }
      await Promise.all([worker(),worker()]);
    }
    load().catch(()=>{});
    return ()=>{active=false;};
  },[ids]);
  const {chosen,bytes,unknown}=summary(rows,meta);
  const base=rows.find(x=>x.type==='full');
  const reference=base?.enabled?base.source:{titleId:game.titleId||game.id,platform:game.platform};
  const warning=row=>{
    const r=row.source;
    const withFilename={...r,bbFilename:meta[r.id]?.name||r.bbFilename};
    return conflicts(withFilename,{titleId:game.titleId||game.id,platform:game.platform})||
      (row.type==='full'?'':conflicts(withFilename,reference));
  };
  const space=reserve(root,queue.snapshot(),chosen,meta);
  const selectedRoute=routeName(route);
  const total=(unknown?'At least ':'≈ ')+formatBytes(bytes)+(unknown?' + '+unknown+' unknown':'');
  const focus=row=>'edition:'+row.source.id;
  const change=fn=>{if(!lock.current){setMessage('');setRows(fn);}};
  if(picker)return <SourcePicker title={picker.label+' · '+game.title} releases={picker.choices}
    selected={picker.choices.indexOf(picker.source)}
    submit={index=>change(old=>replace(old,picker.key,picker.choices[index],check))}
    onClose={()=>{setPicker(null);focusLater('replace:'+picker.key);}}/>;
  async function submit(){
    if(lock.current||done)return;
    if(!chosen.length)return setMessage('Include at least one item.');
    lock.current=true;setBusy(true);
    let accepted=0;
    try{
      const jobs=queue.snapshot();
      if(jobs.filter(j=>!COMPLETE.includes(j.state)).length+chosen.length>32)throw Error('Too many items for the queue. Select fewer files.');
      const current=reserve(root,jobs,chosen,meta);
      if(current.short>0)throw Error('Estimated shortfall · '+formatBytes(current.short));
      for(const [i,row] of chosen.entries()){
        if(chosen.slice(0,i).some(x=>sameRelease(x.source,row.source)))throw Error('Duplicate link. Replace or exclude one copy.');
        const issue=reason(game,jobs,row.source,row.type);
        if(issue&&issue!=='Installed · version unknown')throw Error(row.label+' · '+issue);
        if(warning(row))throw Error(row.label+' · '+warning(row)+'. Replace or exclude it.');
        if(route!=='none'){
          setMessage('Checking '+routeName(route)+' · '+(i+1)+' / '+chosen.length);
          const available=await eligibleDebrid(row.source,[route],route);
          if(!available.includes(route))throw Error(row.label+' · '+routeName(route)+' unavailable for '+row.source.provider+'. Replace the source or choose Direct.');
        }
      }
      await submitBatch(queue,game,chosen,root,row=>({editionPart:(accepted+1)+"/"+chosen.length+" "+row.label,streamMode:stream,debrid:route,reinstall:row.status==='Installed · version unknown'}),row=>{
        accepted++;
        setRows(old=>old.map(x=>x.key===row.key?{...x,enabled:false,status:'Already in Downloads'}:x));
        setMessage('Queued '+accepted+' / '+chosen.length);
      });
      setDone(true);setMessage(accepted+' added to Downloads. Each file has its own progress.');
    }catch(error){setMessage((accepted?accepted+' queued. ':'')+(error.message||'Check Downloads before retrying.'));}
    finally{lock.current=false;setBusy(false);}
  }
  const close=()=>{if(!lock.current)onClose();};
  return <SideSheet title="Complete Edition" subtitle={game.title+' · '+driveName(root)} onClose={close}>
    <View style={{padding:14,gap:16,paddingBottom:60}}>
      {done?<><Note strong>{message}</Note><Button2 autoFocus label="Done" onPress={close}/></>:<>
      <Note strong>{chosen.length+' selected · '+total}</Note>
      <Note>Review each file before queuing. Sizes can change. Check region and version where metadata is missing. Conflicting DLC entries stay in the regular source picker.</Note>
      {(!base?.enabled)&&<Note warn>Base excluded. Add-ons may require an installed game.</Note>}
      <Button2 autoFocus label={'Route · '+selectedRoute} onPress={()=>{if(!lock.current){setRoute(cycle(routes,route));setMessage('');}}}/>
      <Button2 label={'PKG destination · '+(stream==='here'?'Overdrive':'PS5 Downloads')} onPress={()=>{if(!lock.current)setStream(stream==='here'?'console':'here');}}/>
      {rows.map(row=>{
        const r=row.source,info=inspectSource(r),data=meta[r.id],size=sourceSize(r,0,null,data);
        const detail=[r.provider,version(r),r.label,r.titleId].filter(Boolean).join(' · ');
        const blocked=row.status==='Already in Downloads'||row.status==='Installed version is current or newer';
        return <View key={row.key} style={{padding:18,gap:8,borderRadius:14,backgroundColor:row.enabled?'#202a38':'#18191f'}}>
          <Note strong>{row.label+' · '+(row.enabled?'Included':'Excluded')+' · '+(size.bytes?(size.exact?'':'≈ ')+formatBytes(size.bytes):'Size unknown')}</Note>
          <Note>{detail}</Note>
          <Note>{data?.name||r.bbFilename||info.named||'Filename unavailable · '+r.id}</Note>
          {!!r.parts?.length&&<Note>{r.parts.length+' parts in this set'}</Note>}
          {row.ambiguous&&<Note warn>Unspecified pack. May overlap with named DLC.</Note>}
          {!!row.status&&<Note warn>{row.status}</Note>}
          {!!warning(row)&&<Note warn>{warning(row)}</Note>}
          <View style={{flexDirection:'row',gap:14}}>
            {!blocked&&<Button2 focusKey={focus(row)} label={row.enabled?'Exclude':'Include'} onPress={()=>change(old=>old.map(x=>x.key===row.key?{...x,enabled:!x.enabled}:x))}/>}
            {row.choices.length>1?<Button2 focusKey={'replace:'+row.key} variant="outline" label={'Replace · '+row.choices.length} onPress={()=>{if(!lock.current)setPicker(row);}}/>:<Note>One source</Note>}
          </View>
        </View>;
      })}
      {!rows.length&&<Note>No available sources.</Note>}
      <Note strong>{chosen.length+' selected · '+total}</Note>
      <Note warn={space.short!==0}>{space.short===null?'Free space unknown':space.short?'Estimated shortfall · '+formatBytes(space.short):'Estimated storage · '+formatBytes(space.need)+(unknown?' plus unknown files':'')}</Note>
      {!!message&&<Note warn>{message}</Note>}
      <Button2 variant="primary" label={busy?'Checking queue…':'Queue selected files'} onPress={submit}/>
      <Button2 label="Cancel" onPress={close}/>
      </>}
    </View>
  </SideSheet>;
}
