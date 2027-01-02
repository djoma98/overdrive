// ../pub-game-store/native/state/release-cache.js
// reconstructed from the esbuild bundle in eboot.bin

import { pausedSource } from './paused-hosts.js';
import { isDlcPack, isPatchOnly, releaseSets } from './release-sets.js';

  var KEPT2 = 6;
  function createReleaseCache(read) {
    const games2 = /* @__PURE__ */ new Map();
    return (file) => {
      if (!/^data\/releases\/[a-z0-9%_-]+\.json$/i.test(file)) throw new Error("Invalid release data path.");
      let releases = games2.get(file);
      if (!releases) {
        const parsed = JSON.parse(read(file));
        if (!Array.isArray(parsed)) throw new Error("Invalid release data; rebuild the catalog.");
        // Each source carries its game's title ID (CUSA for PS4, PPSA for PS5),
        // including sources that do not explicitly name their console.
        const titleId = /([a-z0-9]+)\.json$/i.exec(file)[1].toUpperCase();
        // A paused browser host's sources are left out here, before any screen sees them. A source that
        // names its own file's title ID (another region's edition, tools/import-superpsx.py) keeps it:
        // the queue downloads by it, and the browser capture looks for it in the file's name.
        // A DLC pack (the scene's dlc_emu kits) or a backport's files alone go too: nothing on the
        // console installs them, so offering them only leads to a download that then says there was
        // nothing to install. A DLC in a PS5 package stays, as does anything holding the game itself.
        const notes = [];
        // Also handle installed snapshots made before these page types were known.
        for(const r of parsed){
          if(!r.bbCatalog)continue;
          const url=r.browserUrl||r.url;
          if(r.health==='dead')r.unavailableReason='Reported dead';
          if(r.unavailableReason==='Unverified file or unsupported host' &&
             (!r.browserUrl||r.browserUrl===r.url) &&
             /^https:\/\/(?:www\.)?(?:rootz\.so\/d\/[\w-]{4,32}|blinkupload\.com\/[a-z]\/[\w-]{16}|buzzheavier\.com\/[a-z0-9]{12}|datanodes\.(?:to|co)\/[a-z0-9]{12}(?:\/[^?#\\\s]+)?)\/?$/i.test(url)){
            delete r.unavailableReason;
            r.requiresBrowser=true;
            r.browserUrl=url;
          }
        }
        releases = releaseSets(parsed.filter(release => {
          const paused = pausedSource(release);
          const filtered = !(release.source === 'blackbox-extra' && release.bbAddon === true) &&
            (isDlcPack(release) || isPatchOnly(release));
          if(release.bbCatalog && (release.health==='dead'||release.partOnly)){
            notes.push({...release,reason:release.partOnly?'Individual volume':'Reported dead'});return false;
          }
          if (release.bbCatalog && (paused || filtered || (release.unavailableReason && release.provider !== "Archive.org"))) {
            notes.push({...release, reason: paused ? 'Provider paused' : release.unavailableReason || 'Unsupported format'});
            return false;
          }
          return !paused && !filtered;
        }).map((release) => ({
          titleId,
          ...release,
          platform: String(release.platform || "").toLowerCase() === "ps5" ? "ps5"
            : String(release.platform || "").toLowerCase() === "ps4" ? "ps4"
            : (release.titleId || titleId).startsWith("PPSA") ? "ps5" : "ps4"
        })));
        if(releases.some(r=>r.parts)) {
          const accounted = new Set(notes.map(r=>r.id));
          for(const r of releases) {
            accounted.add(r.id);
            for(const part of r.parts||[])for(const source of part.sources)accounted.add(source.id);
          }
          for(const r of parsed)if(r.bbCatalog&&!accounted.has(r.id))notes.push({...r,reason:'Conflicting multipart volume'});
        }
        const ids=new Set(releases.map(r=>r.id));
        releases=releases.flatMap(r=>{
          if(!r.bbCatalog||r.parts||r.altLink||!r.id||ids.has(r.id+'-alt')||r.unavailableReason||
             !/^https:\/\/(?:www\.)?buzzheavier\.com\/[a-z0-9]{12}$/i.test(r.browserUrl||r.url))return [r];
          return [r,{...r,id:r.id+'-alt',altLink:true,bbAlternate:true}];
        });
        if (notes.length) Object.defineProperty(releases, 'notes', {value:notes});
        if (games2.size === KEPT2) games2.delete(games2.keys().next().value);
      }
      games2.delete(file);
      games2.set(file, releases);
      return releases;
    };
  }

export { createReleaseCache };
