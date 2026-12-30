// Display-only metadata. A response must never change the queued file, URL or expected size.
import { byteCount, pageBytes } from './source-size.js';
import { cancellation } from '../state/download-sources.js';

const pages = new Set(['akirabox.com','akirabox.to','filekeeper.net','datanodes.to','datanodes.co',
  'datavaults.co','rootz.so','blinkupload.com','buzzheavier.com','bzzhr.to','1fichier.com',
  'gofile.io','mediafire.com','mocha.my','rapidgator.net','ranoz.gg','fileditchfiles.st',
  'itsfileditchfiles.st','fileditchalbums.st','transfer.it','fuckingfast.net','filecrypt.cc',
  'link-vault.org','keepshield.org','mega.nz']);
const viking = new Set(['vikingfile.com','vik1ngfile.site','vik1ngf1le.online']);
const ext = /\.(?:7z|rar|zip|tar|gz|xz|zst|zstd|pkg|exfat|fpkg|ffpkg|ffpfsc|ffpfms|ffpfs|bin|iso|img|elf|mp4|mkv|pdf|nsz|sfo|pup|r\d\d|z\d\d)(?:\.\d{3})?$/i;
function clean(value) {
  if (typeof value !== 'string' || value.length > 512) return '';
  const name = value.trim();
  if (!ext.test(name) || /[\\/?#<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)) return '';
  if (/^(?:CUSA|PPSA)\d{5}-(?:game|patch|dlc)-.*-r[0-9a-f]{8,}\./i.test(name) || /^set-[a-f0-9]+\./i.test(name)) return '';
  return name;
}
function decoded(value) {
  try { return clean(decodeURIComponent(value)); } catch { return ''; }
}
export function inspectSource(release) {
  const row = release.parts?.[0]?.sources?.[0] || release;
  const url = String(row.browserUrl || row.url || '');
  const plain = url.split(/[?#]/)[0];
  const match = /^https:\/\/(?:www\.)?([a-z0-9.-]+)(\/[^\s\\]*)?$/i.exec(plain);
  const host = match?.[1].toLowerCase() || '';
  const path = match?.[2] || '/';
  const hash = viking.has(host) && /^\/f\/([a-z0-9]{10})\/?$/i.exec(path)?.[1];
  const fragment = url.includes('#') ? url.slice(url.indexOf('#')+1) : '';
  const named = clean(row.fileName) || clean(row.originalName) || clean(row.displayFilename) || decoded(fragment) ||
    decoded(plain.split('/').pop()) || clean(row.filename);
  const placeholder = /^([A-Z]{4}\d{5})\.[a-z0-9]+$/i.test(named);
  const page = (pages.has(host) || hash) && !url.includes('?') && !/[\s\\]/.test(plain) &&
    plain.length < 1024 && !/\/(?:folder|download)(?:\/|$)/i.test(path) && (!ext.test(path) || host === "filekeeper.net") ? plain : '';
  // 1fichier uses a bare share ID as the query string.
  const share = host === '1fichier.com' && /^https:\/\/(?:www\.)?1fichier\.com\/\?[a-z0-9_-]{5,64}$/i.test(url);
  return {host, path, hash, page: share ? url : page, named, lookup: !named || placeholder};
}

function text(value) {
  const entities = {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
  return value.replace(/<[^>]{1,300}>/g,'').replace(/&(amp|quot|apos|lt|gt|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi, (_, code) => {
    if (code[0] !== '#') return entities[code.toLowerCase()];
    const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2),16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  }).trim();
}
export function pageName(html) {
  const source = String(html).slice(0, 1048576);
  const patterns = [
    /<td\b[^>]{0,240}>\s*([^<]{1,280})<\/td>/gi,
    /["'](?:originalName|fileName)["']\s*:\s*["']([^"'<]{1,300})["']/gi,
    /(?:data-scan-file|data-file-?name|data-filename|data-original-name)\s*=\s*["']([^"']{1,500})["']/gi,
    /<(?:h1|h2|h3)\b[^>]{0,400}\btitle=["']([^"']{1,500})["']/gi,
    /(?:id|class)=["'][^"']{0,100}\b(?:file-name|filename|dl-fname|fw-bold)\b[^"']{0,100}["'][^>]{0,300}>([^<]{1,500})</gi,
    /<meta\b[^>]{0,300}(?:og:title|twitter:title)["'][^>]{0,200}content=["']([^"']{1,500})["']/gi,
    /<(title|h[1-4])\b[^>]{0,500}>([\s\S]{1,800}?)<\/\1>/gi
  ];
  for (const pattern of patterns) {
    for (let i=0; i<24; ++i) {
      const match = pattern.exec(source);
      if (!match) break;
      const label = text(match[2] || match[1]).replace(/^download(?: file)?\s*[:\-]?\s+/i,'');
      const candidate = clean(label) || clean(label.replace(/\s+(?:\||[-–—·])\s+[^|]{1,75}$/,'').replace(/\s*\([0-9.]+ [GMKT]i?B\)$/i,''));
      if (candidate) return candidate;
    }
  }
  return '';
}

export function createNameLookup(http) {
  const cache = new Map(), pending = new Map();
  function keep(key, name) {
    if (cache.size >= 300) cache.delete(cache.keys().next().value);
    cache.set(key,{name, until: Date.now() + (name ? 1800000 : 60000)});
    return name;
  }
  function hit(key) {
    const entry = cache.get(key);
    return entry && entry.until > Date.now() ? entry.name : undefined;
  }
  async function request(url, options, json) {
    const task = cancellation();
    const timer = setTimeout(()=>task.cancel(),5500);
    try {
      const r = await http.request(url,{compressed:true, followRedirects:false, maxBytes:json?131072:1048576,
        ...options,signal:task.signal});
      if (!r.ok) return null;
      return json ? await r.json() : await r.text();
    } catch { return null; }
    finally { clearTimeout(timer); }
  }
  async function batch(ids) {
    const data = await request('https://vikingfile.com/api/check-file',{
      method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:ids.map(id=>'hash%5B%5D='+encodeURIComponent(id)).join('&')
    },true);
    const entries = Array.isArray(data) ? data : ids.length === 1 && data ? [data] : [];
    for (const id of ids) {
      const row = entries.find(r=>r && (r.hash === id || (!r.hash && ids.length === 1)));
      keep('vf:'+id, row && row.exist !== false ? {name:clean(row.name),bytes:byteCount(row.size)} : null);
    }
  }
  async function metadata(hashes) {
    const ids = [...new Set(hashes)].filter(id=>/^[a-z0-9]{10}$/i.test(id));
    const missing = ids.filter(id=>hit('vf:'+id) === undefined);
    for (let i=0; i<missing.length; i+=100) await batch(missing.slice(i,i+100));
    return new Map(ids.map(id=>[id,hit('vf:'+id) || null]));
  }
  async function lookup(info) {
    const {host,path,page} = info;
    const blink = host === 'blinkupload.com' && /^\/f\/([\w-]{8,64})\/?$/.exec(path);
    const mocha = host === 'mocha.my' && /^\/share\/([\w-]{4,128})\/?$/.exec(path);
    if (blink || mocha) {
      const api = blink ? 'https://api.blinkupload.com/api/v1/public/files/'+blink[1] :
        'https://api.mocha.my/api/shares/'+mocha[1];
      const doc = await request(api,{},true);
      const obj = doc?.share || doc?.data?.file || doc?.file || doc?.data || doc;
      const name = clean(obj?.originalName || obj?.fileName);
      const bytes = byteCount(obj?.fileSize ?? obj?.size ?? obj?.sizeBytes);
      if (name || bytes) return {name,bytes};
    }
    const markup = await request(page,{followRedirects:true},false);
    if (!markup) return null;
    const data = {name:pageName(markup),...pageBytes(markup)};
    return data.name || data.bytes || data.approx ? data : null;
  }
  function pageInfo(info) {
    if (!info.page) return Promise.resolve(null);
    const key = info.page;
    if (hit(key) !== undefined) return Promise.resolve(hit(key));
    if (!pending.has(key)) pending.set(key,lookup(info).then(name=>keep(key,name),()=>keep(key,'')).finally(()=>pending.delete(key)));
    return pending.get(key);
  }
  const names = async hashes => new Map([...(await metadata(hashes))].map(([id,item])=>[id,item?.name || '']));
  const page = async info => (await pageInfo(info))?.name || '';
  return {names,page,metadata,pageInfo};
}
