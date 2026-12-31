import React,{useEffect,useState,useRef} from 'react';
import {Controller,FileSystem as fs,Image,Text,View} from '@ps5-react/core';
import {Button2} from './Button.jsx';
import {SideSheet} from './SideSheet.jsx';
import {coverChoices} from './cover-loader.js';
import {useWishlist} from '../state/store.jsx';
import {games} from '../data/catalog.js';
import {getGame} from '../state/catalog.js';
import {installedTitles,gameInstalled} from '../state/installed-games.js';
import {downloadQueue,driveName,freeBytes,storageRoots} from '../state/downloads.js';
import {activeMode,linkedDebrid} from '../state/debrid.js';
import {stillNeeded} from '../state/space.js';
import {formatBytes} from '../state/size.js';
import {history,read,write,enableRanking,invalidate} from '../state/lab-store.js';
import {plan,light} from '../state/lab.js';

let syncLights=()=>{};
export function useLab(){
  useEffect(()=>{
    enableRanking(()=>{
      const mode=activeMode(),linked=linkedDebrid();
      return mode==='ask' && linked.length===1 ? linked[0] : mode;
    });
    let off,color,timer;
    function paint(next){
      if(next===color)return;
      try{if(next)Controller.setLightBar(next);else Controller.resetLightBar();color=next;}catch{}
    }
    function stop(){off?.();off=null;clearTimeout(timer);paint(undefined);}
    syncLights=()=>{
      stop();
      if(!read('lab-options').lights)return;
      const queue=downloadQueue();
      let previous=new Map();
      off=queue.subscribe(jobs=>{
        const next=light(jobs);
        const finished=jobs.some(j=>['downloaded','installed','installer-required'].includes(j.state) &&
          ['downloading','verifying','extracting','installing'].includes(previous.get(j.id)));
        previous=new Map(jobs.map(j=>[j.id,j.state]));
        if(next){clearTimeout(timer);paint(next);}
        else if(finished){paint('#30e787');timer=setTimeout(()=>paint(undefined),3500);}
        else if(color!=='#30e787')paint(undefined);
      });
    };
    syncLights();
    return ()=>{stop();syncLights=()=>{};};
  },[]);
}
function Note({children}){
  return <Text style={{fontFamily:'Inter-Regular',fontSize:21,lineHeight:30,color:'#d1dbea'}}>{children}</Text>;
}
function Row({label,onPress,autoFocus}){
  return <Button2 variant="outline" label={label} onPress={onPress} autoFocus={autoFocus}/>;
}
const goals=[10,25,50,100,150,200,250,300];
function space(root){
  const busy=downloadQueue().snapshot().filter(j=>j.root===root && !['downloaded','installed','cancelled','failed','installer-required'].includes(j.state));
  const paths=new Set(busy.flatMap(j=>[j.output,j.downloadDestination,j.destination]));
  const files=[];
  for(const folder of ['archives','packages','files']){
    const dir=root+'/downloads/'+folder;
    try{
      for(const e of fs.readDir(dir)){
        const path=dir+'/'+e.name;
        if(e.isDirectory || !e.size || /^\.|\.(part|tmp|resume|complete|json|lock)$/i.test(e.name) || paths.has(path))continue;
        files.push({path,name:e.name,size:e.size});
      }
    }catch{}
  }
  return {root,free:freeBytes(root),reserved:busy.reduce((n,j)=>n+stillNeeded(j),0),
    files:files.sort((a,b)=>b.size-a.size).slice(0,20)};
}
function Planner(){
  const [disk,setDisk]=useState(()=>space(storageRoots()[0]));
  const [goal,setGoal]=useState(2),[chosen,setChosen]=useState([]);
  const sum=chosen.reduce((n,f)=>n+f.size,0);
  const result=plan(disk.free,disk.reserved,goals[goal]*1024**3,sum);
  function change(next){
    const roots=storageRoots();
    setDisk(space(roots[(roots.indexOf(disk.root)+next)%roots.length]||roots[0]));setChosen([]);
  }
  return <>
    <Row label={driveName(disk.root)+' · Switch drive'} onPress={()=>change(1)}/>
    <Row label={'Target · '+goals[goal]+' GiB'} onPress={()=>setGoal((goal+1)%goals.length)}/>
    <Row label="Rescan and clear selection" onPress={()=>change(0)}/>
    <Note>{result?'Free '+formatBytes(disk.free)+' · Reserved '+formatBytes(disk.reserved)+' · Selected '+formatBytes(sum):'Free space unavailable'}</Note>
    <Note>{result?(result.short?formatBytes(result.short)+' still needed':'Target fits after selection'):'Check the drive connection.'}</Note>
    <Note>Estimate only. Includes known queue sizes. Review up to 20 large files. Use Files separately to delete anything.</Note>
    {!disk.files.length && <Note>No eligible files in the download folders.</Note>}
    {disk.files.map(f=><View key={f.path} style={{gap:6}}>
      <Note>{f.name}</Note>
      <Row label={(chosen.includes(f)?'Remove from estimate · ':'Count · ')+formatBytes(f.size)}
        onPress={()=>setChosen(chosen.includes(f)?chosen.filter(x=>x!==f):[...chosen,f])}/>
    </View>)}
  </>;
}
function activity(){
  const log=history();
  if(!log)return ['No readable ShadowMount debug log found under /data. Logs over 2 MiB are skipped.'];
  const total=new Map();
  for(const {id,seconds} of log.rows)total.set(id,(total.get(id)||0)+seconds);
  const names=new Map(games.map(g=>[g.titleId||g.id,g.title]));
  return [log.file,log.last||'No matching events',log.rows.length+' paired sessions · '+log.incomplete+' unmatched or excluded',
    'Estimates from retained logs only. Idle time counts. A missing stop cannot confirm a crash.'+(log.partial?' Some log data was skipped.':''),
    ...[...total].sort((a,b)=>b[1]-a[1]).slice(0,25).map(([id,t])=>(names.get(id)||id)+' · '+Math.floor(t/3600)+'h '+Math.floor(t%3600/60)+'m '+t%60+'s')];
}
export function LabSheet({onClose}){
  const wishlist=useWishlist();
  const [options,setOptions]=useState(()=>read('lab-options'));
  const [panel,setPanel]=useState(''),[notes,setNotes]=useState([]);
  const [message,setMessage]=useState('');
  const timer=useRef();
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function toggle(field,value){
    const next={...options,[field]:value};
    if(!write('lab-options',next))return setMessage('Could not save preferences.');
    setOptions(next);invalidate();if(field==='lights')syncLights();setMessage('');
  }
  function warm(){
    clearTimeout(timer.current);
    try{
      const titles=installedTitles(fs);
      const list=[...wishlist.map(getGame),...games.filter(g=>gameInstalled(titles,g))];
      const urls=[...new Set(list.map(g=>g?.art && coverChoices(g.art)[0]).filter(x=>/^https:\/\//i.test(x)))];
      let i=0;
      function batch(){
        if(!urls.length)return setMessage('No remote posters found in favorites or installed games.');
        try{Image.warm(urls.slice(i,i+4));}catch{return setMessage('Image cache unavailable.');}
        i=Math.min(i+4,urls.length);
        setMessage('Posters requested · '+i+' / '+urls.length);
        if(i<urls.length)timer.current=setTimeout(batch,1200);
      }
      batch();
    }catch{setMessage('Could not load the poster list.');}
  }
  function show(key,data){setPanel(panel===key?'':key);setNotes(data);}
  return <SideSheet title="Overdrive Lab" subtitle="Experimental tools · Local data" onClose={onClose}>
    <View style={{gap:16,padding:18,paddingBottom:80}}>
      <Row autoFocus label={'Host ranking · '+(options.rank===false?'Off':'On')} onPress={()=>toggle('rank',options.rank===false)}/>
      <Note>Two results on the same route enable ranking. Choose a provider or Direct for consistent comparisons.</Note>
      <Row label="Host results" onPress={()=>show('hosts',Object.entries(read('lab-hosts')).reverse().map(([key,r])=>key+' · '+r.ok+'/'+r.n+' succeeded'+(r.speed?' · '+r.speed.toFixed(1)+' MB/s':'')))}/>
      {panel==='hosts' && !notes.length && <Note>No measured transfers yet.</Note>}
      {panel==='hosts' && notes.map((n,i)=><Note key={i}>{n}</Note>)}
      <Row label={'Controller light · '+(options.lights?'On':'Off')} onPress={()=>toggle('lights',!options.lights)}/>
      <Note>Blue downloading · Purple processing · Orange paused · Red failed · Green finished</Note>
      <Row label="Preload favorite and installed posters" onPress={warm}/>
      <Note>Keep this panel open while requests queue. Cached posters can be evicted as space fills.</Note>
      {!!message && <Note>{message}</Note>}
      <Row label="Playtime and last launch" onPress={()=>show('activity',activity())}/>
      {panel==='activity' && notes.map((n,i)=><Note key={i}>{n}</Note>)}
      <Row label="Make Room" onPress={()=>show('space',[])}/>
      {panel==='space' && <Planner/>}
      <Row label="Close" onPress={onClose}/>
    </View>
  </SideSheet>;
}
