// Limit speculative work to one row. Drop stale requests before starting the next one.
export function makeLookahead(columns,choose,load,clock={setTimeout,clearTimeout,now:Date.now}){
  let row=-1, list, timer, queue=[];
  const recent=new Map(), pending=new Set();
  function pump(){
    while(queue.length && pending.size<2){
      const uri=queue.shift();
      if(!uri || pending.has(uri) || (recent.has(uri)&&clock.now()-recent.get(uri)<30000))continue;
      pending.add(uri);
      Promise.resolve().then(()=>load(uri)).then(()=>{
        recent.delete(uri);
        recent.set(uri,clock.now());
        if(recent.size>48)recent.delete(recent.keys().next().value);
      },()=>{}).finally(()=>{pending.delete(uri);pump();});
    }
  }
  function cancel(){
    clock.clearTimeout(timer);
    queue=[]; row=-1; list=undefined;
  }
  function focus(items,index){
    const next=Math.floor(index/columns);
    if(list===items && row===next)return;
    const target=next+(list===items && next<row?-1:2);
    cancel();list=items;row=next;
    if(target<0)return;
    timer=clock.setTimeout(()=>{
      queue=items.slice(target*columns,(target+1)*columns).map(choose);
      pump();
    },45);
  }
  return {focus,cancel};
}
