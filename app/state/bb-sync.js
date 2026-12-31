// Keep saves, the download queue and app updates separate from immutable catalog snapshots.
const url='https://raw.githubusercontent.com/djoma98/overdrive/bb-catalog/';
const hash=h=>typeof h==='string' && /^[0-9a-f]{64}$/.test(h);
export function createSync(fs,http,downloads,archives,dir,headless,bundled,now=Date.now) {
  const root=dir+'/bb-v1',path=name=>root+'/'+name+'.json';
  const status='/data/ps5-react/PPSA99059/service/ipc/status.json';
  const json=file=>JSON.parse(fs.readFile(file));
  function get(file) {try{return fs.exists(file)?json(file):null;}catch{return null;}}
  function write(name,obj) {
    const target=path(name);
    fs.mkdir(root,{recursive:true});
    const data=JSON.stringify(obj);
    fs.writeFile(target+'.tmp',data);
    if(fs.readFile(target+'.tmp')!==data) throw Error('Incomplete write');
    fs.rename(target+'.tmp',target);
  }
  const live=()=>{const s=get(status);return s&&!s.stopped&&Math.abs(now()-s.heartbeat)<15000?s:null;};
  let revision=bundled;
  function read(id,verify=false) {
    if(!hash(id)||id===bundled)return null;
    const base=root+'/'+id;
    const index=json(base+'/index.json');
    if(index.schema!==1||!Array.isArray(index.chunks)||index.chunks.length>256||index.count<3500)throw Error('Bad catalog');
    const result={games:[],twins:[],formats:{},base};
    const files=json(base+'/data/catalog/index.json');
    if(files.format!==1||!files.files)throw Error('Missing catalog index');
    const packs=new Set();
    let count=0;
    index.chunks.forEach((group,n)=>{
      if(group!=='games'&&group!=='twins')throw Error('Bad group');
      const chunk=json(base+'/titles-'+n+'.json');
      if(!Array.isArray(chunk)||chunk.length>96)throw Error('Bad chunk');
      for(const g of chunk) {
        if(!/^(?:CU|PP)SA\d{5}$/.test(g.id)||result.formats[g.id]||typeof g.title!=='string'||!g.art||
          ![g.genres,g.providers,g.features,g.bbFormats].every(Array.isArray))throw Error('Bad title');
        for(const kind of ['pages','releases']){
          const pack=files.files['data/'+kind+'/'+g.id+'.json'];
          if(!/^pack-\d{4,6}\.json$/.test(pack))throw Error('Missing entry');
          packs.add(pack);
        }
        count++;
        result.formats[g.id]=verify?true:g.bbFormats;
        if(!verify)result[group].push(g);
      }
    });
    if(count!==index.count)throw Error('Incomplete titles');
    for(const pack of packs) {
      const file=base+'/data/catalog/'+pack;
      if(!fs.exists(file)) throw Error('Missing pack');
      if(verify) {
        const text=fs.readFile(file);
        if(text.length>262144)throw Error('Invalid pack size');
        const parsed=JSON.parse(text);
        if(!parsed||Array.isArray(parsed)||!Object.keys(parsed).length)throw Error('Empty pack');
        for(const [key,raw] of Object.entries(parsed)) {
          if(files.files[key]!==pack||typeof raw!=='string')throw Error('Invalid pack');
          JSON.parse(raw);
          delete files.files[key];
        }
      }
    }
    if(verify&&Object.keys(files.files).length) throw Error('Incomplete pack');
    if(verify)return count;
    revision=id;
    return result;
  }
  function load() {
    const active=get(path('active'))||{};
    const pending=get(path('pending'));
    if(!headless && pending && hash(pending.id) && !live()) {
      try {
        const next=read(pending.id);
        if(!next && pending.id!==bundled)throw Error('Invalid snapshot');
        if(active.id!==pending.id) write('active',{id:pending.id,previous:active.id||bundled});
        try{fs.remove(path('pending'));}catch{}
        return next;
      }catch{}
    }
    for(const id of [active.id,active.previous]){
      if(id===bundled)return null;
      try{const snapshot=read(id);if(snapshot)return snapshot;}catch{}
    }
    return null;
  }
  const api=file=>'https://api.github.com/repos/djoma98/overdrive/contents/'+file+'?ref=bb-catalog';
  const rawHeaders={Accept:'application/vnd.github.raw+json','User-Agent':'Overdrive'};
  let busy, phase;
  function refresh(manual=false) {
    if(busy)return busy;
    busy=check(manual).catch(e=>{console.log('[BB] '+e.message);return 'Refresh failed · '+phase;}).finally(()=>{busy=null;});
    return busy;
  }
  async function check(manual) {
    phase='local state';
    const meta=get(path('meta'))||{},age=now()-meta.checked;
    if(!manual&&age>=0&&age<21600000)return;
    if(live()?.jobs?.some(j=>['downloading','connecting','extracting','verifying','resolving'].includes(j.state)))return 'Busy · retry after transfers';
    const headers={Accept:'application/json','User-Agent':'Overdrive'};
    if(!manual&&typeof meta.tag==='string'&&/^[\x20-\x7e]{1,256}$/.test(meta.tag))headers['If-None-Match']=meta.tag;
    let res,m;
    for(const backup of [false,true]){
      phase='manifest';
      try{
        res=await http.request(backup?api('manifest.json'):url+'manifest.json'+(manual?'?check='+now():''),
          {headers:backup?rawHeaders:headers,maxBytes:8192});
        if(!backup&&!manual&&headers['If-None-Match']&&res.status===304){
          write('meta',{...meta,checked:now()});return 'Up to date';
        }
        if(!res.ok){phase='manifest HTTP '+res.status;throw Error(phase);}
        phase='manifest data';
        m=JSON.parse(await res.text());
        const id=m.sha256;
        if(m.schema!==1||!hash(id)||!Number.isSafeInteger(m.bytes)||m.bytes<1024||m.bytes>33554432||
           !Number.isInteger(m.count)||m.count<3500||m.count<(meta.count||0)*.85||
           !Number.isFinite(Date.parse(m.generated))||Date.parse(m.generated)<Date.parse(meta.generated))throw Error('Invalid manifest');
        break;
      }catch(e){if(backup)throw e;}
    }
    const id=m.sha256;
    phase='local storage';
    fs.mkdir(root,{recursive:true});
    const active=get(path('active'))||{}, previous=get(path('pending'))?.id;
    const current=active.id||bundled;
    if(id!==bundled && !([current,previous].includes(id) && meta.verified===id && fs.exists(root+'/'+id+'/index.json'))) {
      const target=root+'/'+id;
      if(!fs.exists(target)) {
        const stage=root+'/staging';
        if(fs.exists(stage))await fs.removeAsync(stage);
        let zip;
        for(const backup of [false,true]){
          phase='archive download';
          zip=root+'/'+id+(backup?'-api':'')+'.zip';
          if(fs.exists(zip))await fs.removeAsync(zip);
          try{
            await downloads.enqueue({url:backup?api(id+'.zip'):url+id+'.zip',destination:zip,
              headers:backup?rawHeaders:{'User-Agent':'Overdrive'},connections:1,
              sha256:id,expectedBytes:m.bytes,rejectHtml:true}).done;
            break;
          }catch(e){if(backup)throw e;}
        }
        phase='unpacking';
        await archives.extract({sources:[zip],destination:stage,maxBytes:96*1024**2}).done;
        fs.rename(stage,target);
        try{fs.remove(zip);}catch{}
      }
      try {
        phase='verification';
        const candidate=read(id,true);
        if(candidate!==m.count)throw Error('Wrong count');
      }catch(e){if(![active.id,active.previous,previous].includes(id))await fs.removeAsync(target);throw e;}
    }
    phase='saving';
    if(current!==id)write('pending',{id});
    else if(previous)fs.remove(path('pending'));
    const delta=m.count-(meta.count||m.count);
    console.log('[BB] verified '+id.slice(0,8)+' titles='+m.count+' change='+delta+' DLC='+Number(m.stats?.dlc||0)+' covers='+Number(m.stats?.covers||0));
    write('meta',{verified:id,delta,checked:now(),tag:res.headers?.etag,count:m.count,generated:m.generated});
    try {
      for(const file of fs.readDir(root))if(hash(file.name)&&![id,active.id,active.previous].includes(file.name))
        await fs.removeAsync(root+'/'+file.name);
    }catch{}
    return current===id?'Up to date':'Ready · restart console';
  }
  function details() {
    const meta=get(path('meta'));
    const date=meta?.checked ? new Date(meta.checked).toISOString().slice(0,16).replace('T',' ')+' UTC' : 'No successful check yet';
    const count=meta?.count ? ' · '+meta.count+' titles'+(meta.delta?' ('+(meta.delta>0?'+':'')+meta.delta+')':''):'';
    return 'Active '+String(revision||'local').slice(0,8)+' · '+date+count+(get(path('pending'))?' · Restart pending':'');
  }
  function label() {
    const meta=get(path('meta'));
    if(get(path('pending')))return 'Refresh catalog · restart pending';
    return 'Refresh catalog · '+String(revision||'local').slice(0,7)+(meta?.checked?' · '+meta.count+(meta.delta?' ('+(meta.delta>0?'+':'')+meta.delta+')':''):'');
  }
  return {load,refresh,label,details};
}
