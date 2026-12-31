// Share successful locations, never decoded images or permanent failures.
const listeners = new Map();
const preferred = new Map();
export function refreshCovers() {
  preferred.clear();
  for(const group of listeners.values()) for(const notify of [...group]) notify(null);
}
export function coverLoader(key, candidates, show, clock = {setTimeout, clearTimeout}) {
  const urls = [...new Set(candidates.filter(Boolean))];
  let timer, stopped = false, generation = 0, round = 0, transient = 0;
  let remaining = [], current = '', loaded = false;
  const cancel = () => clock.clearTimeout(timer);
  const order = url => urls.includes(url) ? [url, ...urls.filter(item => item !== url)] : urls.slice();
  function load() {
    cancel();
    const id = ++generation;
    current = remaining.shift();
    if (!current) {
      show(null);
      if (round < 2) {
        const delay = [800,4500][round++] + Math.floor(Math.random()*650);
        timer = clock.setTimeout(() => { if (!stopped && generation === id) restart(); }, delay);
      }
      return;
    }
    const url = current;
    function fail(event) {
      if (id !== generation || stopped) return;
      if (loaded) {
        loaded=false;
        if(preferred.get(key)===url) preferred.delete(key);
        round=0;
        transient=0;
      }
      cancel();
      if (/registry is full/i.test(event?.nativeEvent?.error || '') && transient++ < 3) {
        generation++;
        remaining.unshift(url);
        timer = clock.setTimeout(() => { if (!stopped && !loaded && generation === id+1) load(); }, 400*transient);
        return;
      }
      load();
    }
    timer = clock.setTimeout(()=>{if (!loaded) fail();}, remaining.length && !round ? 6000 : 15000);
    show({uri:url, attempt:id, onError:fail, onLoad(){
      if (stopped || id !== generation || loaded) return;
      loaded = true;
      cancel();
      preferred.delete(key);
      preferred.set(key,url);
      if (preferred.size > 512) preferred.delete(preferred.keys().next().value);
      for (const notify of listeners.get(key) || []) notify(url);
      return true;
    }});
  }
  function restart(url = preferred.get(key)) {
    if (stopped || loaded) return;
    remaining = order(url);
    load();
  }
  function notify(url) {
    if (url===null && !loaded) { round=0; transient=0; restart(); return; }
    if (!loaded && url !== current && urls.includes(url)) restart(url);
  }
  if (urls.length) {
    if (!listeners.has(key)) listeners.set(key,new Set());
    listeners.get(key).add(notify);
    restart();
  }
  return () => {
    stopped = true;
    cancel();
    const group = listeners.get(key);
    group?.delete(notify);
    if (!group?.size) listeners.delete(key);
  };
}

export function preferredCover(game) {
  const urls=coverChoices(game.art), cached=preferred.get(game.id);
  return urls.includes(cached)?cached:urls[0];
}

export function coverChoices(art) {
  const posters = [...new Set([art.cover,...(art.coverFallbacks || [])].filter(Boolean))];
  if (art.square) return posters;
  // Some archive icons return an HTML error. Keep them behind the other art.
  const archive = url => /^https:\/\/(?:[^/]+\.)?archive\.org\//i.test(url);
  const choices = posters.filter(url=>!archive(url));
  const high = choices.filter(url=>url.startsWith('https://images.igdb.com/') && url.includes('/t_cover_big/'))
    .map(url=>url.replace('/t_cover_big/','/t_cover_big_2x/'));
  return [...new Set([...high, ...choices, ...posters.filter(archive), ...(posters.length ? [] : [art.hero])].filter(Boolean))];
}
