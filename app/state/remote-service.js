import {FileSystem,Packages,Platform,Notifications} from '@ps5-react/core';
import {createMailbox} from '../../remote/service/mailbox.js';
import {createDiagnostics} from '../../remote/diagnostics.js';

const DIRECTORY='/data/ps5-react/PPSA99059/service';
export const serviceAvailable=()=>Platform.OS==='ps5'&&!Platform.isHeadless&&FileSystem.exists('/app0/overdrive-service.elf');
let client;
export function serviceClient(){return client??=(createServiceClient({fs:FileSystem,packages:Packages,notify:message=>Notifications.show('Overdrive',message)}));}
const PAUSABLE=['queued','resolving','connecting','downloading','verifying','extracting','pausing'];
const BUSY='An older Overdrive service is still busy. Wait for it to finish, then reopen Overdrive';
const MISMATCH='A different Overdrive service is running. Restart your PS5, then reopen Overdrive.';
export function createServiceClient({fs,packages,notify=()=>{},now=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),diagnostics=createDiagnostics('app.service',{now})}) {
  const mailbox=createMailbox(fs,DIRECTORY+'/ipc',diagnostics),listeners=new Set();
  let state=null,starting=null,serial=0,last='',failure='',expected=null,lastNotification='',replaced=false,replacementFailure='',pausedForReplacement=false;
  try{expected=JSON.parse(fs.readFile('/app0/overdrive-service.receipt.json')).identity;}catch{}
  // Different runtimes advance Date.now independently. A changing service stamp
  // proves progress even if their clocks are hours apart.
  let stamp, seenAt, identity, skewed=false;
  const fresh=()=>state && seenAt!=null && now()-seenAt>=0 && now()-seenAt<5000;
  function observe(next){
    if(next?.stopped){stamp=seenAt=undefined;state=null;return false;}
    if(next?.protocol===1 && Number.isFinite(next.heartbeat) && next.heartbeat>0){
      const time=now(), offset=Math.abs(time-next.heartbeat);
      if(stamp!==next.heartbeat || identity!==next.identity){
        const moving=stamp!=null && identity===next.identity;
        stamp=next.heartbeat;identity=next.identity;
        // Only bootstrap a recent snapshot. A cold stale file must advance first.
        seenAt=moving?time:offset<5000?time-offset:undefined;
        if(moving && offset>=5000 && !skewed){
          diagnostics.emit('heartbeat.skew',{ageMs:offset});skewed=true;
        }
        if(offset<2000)skewed=false;
      }
      if(seenAt!=null)state=next;
    }
    if(!fresh())state=null;
    return !!state;
  }
  const publish=()=>{for(const listener of listeners)listener(state);};
  /** An older build's service ignores this build's identity, so it is paused, asked to stop and replaced instead of blocking every action. */
  const busy=()=>pausedForReplacement?BUSY+' and resume your paused downloads in Downloads.':BUSY+'.';
  async function replaceOlderService(old) {
    replaced=true;const started=now();
    const active=(old.jobs||[]).filter(job=>PAUSABLE.includes(job.state));
    diagnostics.emit('service.replacing',{awake:old.awake===true,jobs:active.length});
    try{
      if(old.awake===true) {
        const pauses=new Set(active.map(job=>{const id=nextId();mailbox.submit(id,'queue.pause',{values:[job.id]});return id;}));
        pausedForReplacement=active.length>0;
        const settled=()=>{const status=mailbox.status();return status?.stopped===true||status?.awake===false;};
        for(let waited=now();!settled();await sleep(100)){
          for(const id of pauses)if(mailbox.response(id))pauses.delete(id);
          if(now()-waited>=15000)throw new Error(busy());
        }
        for(const id of pauses)mailbox.response(id);
      }
      const id=nextId();mailbox.submit(id,'service.stop',{});
      for(let waited=now();;await sleep(100)) {
        const reply=mailbox.response(id),status=mailbox.status();
        if(reply&&!reply.ok){diagnostics.emit('service.stopRefused',{error:reply.error});throw new Error(busy());}
        if(status?.stopped)break;
        if(now()-waited>=10000)throw new Error('The older Overdrive service did not stop. Restart your PS5, then reopen Overdrive.');
      }
    }catch(error){pausedForReplacement=false;replacementFailure=error.message;throw error;}
    diagnostics.emit('service.replaced',{durationMs:now()-started,jobs:active.length});
  }
  async function ensure({compatibleOnly=true,retry=false}={}){
    if(starting)return starting;
    observe(mailbox.status());
    const older=compatibleOnly&&!replaced&&fresh()&&expected&&state.identity!==expected;
    if(fresh()&&!older) {
      if(compatibleOnly&&expected&&state.identity!==expected)throw new Error(replacementFailure||MISMATCH);
      return;
    }
    if(starting)return starting;
    // Queue refreshes must not repeatedly relaunch a failing ELF or spam toasts.
    // Explicit actions in Connect a device may retry; a fresh heartbeat recovers automatically.
    if(failure&&!retry)throw new Error(failure);
    starting=(async()=>{
      diagnostics.emit('startup.started',{reused:!!failure});
      const started=now();
      if(older)await replaceOlderService(state);
      if(mailbox.status()?.stopped)await sleep(1000);
      // Recheck across multiple 500 ms publication intervals before launching.
      let check=mailbox.status();
      for(let i=0;i<6 && check && !check.stopped && !observe(check);i++){
        await sleep(250);check=mailbox.status();
      }
      if(observe(check)){
        if(compatibleOnly&&expected&&state.identity!==expected)throw new Error(MISMATCH);
        return;
      }
      await packages.startService();
      diagnostics.emit('loader.ready',{durationMs:now()-started});
      for(let i=0;i<100;i++){
        if(observe(mailbox.status())){
          if(compatibleOnly&&expected&&state.identity!==expected)throw new Error(MISMATCH);
          return;
        }
        await sleep(100);
      }
      throw new Error('The service did not become ready. Start the PS5 ELF loader and reopen Overdrive.');
    })();
    try{await starting;if(pausedForReplacement){pausedForReplacement=false;notify('Overdrive updated its background service. Resume your paused downloads in Downloads.');}failure='';lastNotification='';diagnostics.emit('startup.ready',{protocol:state?.protocol});}
    catch(error){failure=error.message;diagnostics.error('startup.failed',error);if(lastNotification!==failure){lastNotification=failure;notify(failure);}throw error;}
    finally{starting=null;publish();}
  }
  const nextId=()=>now().toString(36)+'_'+(++serial).toString(36)+'_'+Math.random().toString(36).slice(2);
  async function request(method,args={}) {
    const started=now();
    await ensure({compatibleOnly:method!=='service.stop',retry:method.startsWith('service.')});
    const id=nextId();mailbox.submit(id,method,args);
    for(let i=0;i<600;i++){
      const reply=mailbox.response(id);
      if(reply){diagnostics.emit('command.complete',{commandId:id,method,ok:reply.ok,durationMs:now()-started},method==='queue.syncInstalls'?30000:0);if(!reply.ok)throw new Error(reply.error);return reply.value;}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    diagnostics.emit('command.timeout',{commandId:id,method,durationMs:now()-started});
    throw new Error('The service has not answered. Check Downloads before repeating this action.');
  }
  const timer=setInterval(()=>{
    const was=state;
    if(observe(mailbox.status())){
      if(!was)diagnostics.emit('heartbeat.ready',{ageMs:now()-seenAt,protocol:state.protocol});
      failure='';lastNotification='';
      const encoded=JSON.stringify(state);
      if(encoded!==last){last=encoded;publish();}
    }else if(was){
      diagnostics.emit('heartbeat.lost',{ageMs:now()-(seenAt??now())});last='';publish();
    }
  },500);
  void ensure().catch(()=>{});
  return {request,ensure,isLive:()=>observe(mailbox.status()),dispose(){clearInterval(timer);listeners.clear();},get state(){return state;},get error(){return failure;},subscribe(listener){listeners.add(listener);listener(state);return()=>listeners.delete(listener);}};
}
export async function stopForUpdate() {
  if(!serviceAvailable())return;
  const box=createMailbox(FileSystem,DIRECTORY+'/ipc',createDiagnostics('app.update'));
  const status=box.status();
  if(!status||status.stopped)return;
  if(status.awake||!client?.isLive())
    throw new Error('Wait for transfers to finish and reopen Overdrive before updating.');
  if(!client)throw new Error('Reopen Overdrive to verify the service before updating.');
  await client.request('service.stop');
  await new Promise(resolve=>setTimeout(resolve,1100));
  if(!box.status()?.stopped)throw new Error('Service still running. Update cancelled.');
}
export function createServiceQueue(control) {
  // A busy drive can hold the service's status back for longer than the heartbeat allows. Its downloads
  // still exist, so the last list stays on screen until the service reports a new one.
  let known=[];
  const jobs=()=>{if(control.state)known=control.state.jobs||[];return known;};
  const queue={snapshot:jobs,subscribe:listener=>control.subscribe(()=>listener(jobs())),get awake(){return control.state?.awake===true;},get installs(){return true;}};
  const send=(method,values)=>control.request('queue.'+method,{values});
  // Batch submission waits for each reply. Preserve the normal synchronous API.
  queue.enqueueConfirmed=async(game,release,root,options={})=>{
    if(!control.state)throw new Error(control.error||'Background service is starting. Try again shortly.');
    return await send('enqueue',[{id:game.id,title:game.title,titleId:game.titleId},release,root,options]);
  };
  queue.enqueue=(game,release,root,options={})=>{
    if(!control.state){void control.ensure({retry:true}).catch(()=>{});throw new Error(control.error||'The background service is starting. Please try again shortly.');}
    // Queue identity is deterministic in the existing engine, including duplicate suppression.
    void send('enqueue',[{id:game.id,title:game.title,...(game.homebrew?{homebrew:true}:{})},release,root,options]).catch(error=>{if(error.message!==control.error)Notifications.show('Overdrive',error.message);});
    return game.id+'/'+release.id;
  };
  for(const name of ['pause','resume','cancel','install','register','restart','remove','deleteFromDisk','openBrowser','confirmCapturedFile',
    'browserCaptured','reconnect','cancelBrowserCapture','continueWithURL','syncInstalls','packageInstalled','yieldArchives']) {
    queue[name]=(...values)=>{
      const task=send(name,values);
      // Callers that await an action receive its error; fire-and-forget buttons
      // still report it and never create an unhandled rejection.
      void task.catch(error=>{if(error.message!==control.error)Notifications.show('Overdrive',error.message);});
      return task;
    };
  }
  return queue;
}
