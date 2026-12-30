// What the screens and the background service ask about the debrid services: which are linked here,
// and whether one can fetch a release.
import { Http } from '@ps5-react/core';
import { DEBRID, createDebridHosts, debridURL } from './debrid-hosts.js';
import { debridMode } from './debrid-mode.js';
import { services } from './download-services.js';

  var WAIT = 5e3;
  var hosts = createDebridHosts({ http: Http });
  var linkedDebrid = (saved = services()) => DEBRID.filter((service) => saved[service]);
  /** The saved mode, or "ask" when it names a service that is no longer linked. */
  var activeMode = (mode = debridMode(), saved = services()) => mode === "ask" || mode === "off" || saved[mode] ? mode : "ask";

  // Query public host lists only. No file link is submitted here.
  export async function eligibleDebrid(release, linked = linkedDebrid(), mode = activeMode(), lists = hosts, timeout = WAIT) {
    const url = debridURL(release);
    if (!url || mode === "off") return [];
    const results = await Promise.all(linked.map(async service => {
      let timer;
      try {
        const late = new Promise(resolve => { timer = setTimeout(() => resolve(null), timeout); });
        const result = await Promise.race([lists.check(service, url, release.sizeBytes), late]);
        return result?.state === "yes" ? service : "";
      } catch {
        return "";
      } finally {
        clearTimeout(timer);
      }
    }));
    return results.filter(Boolean);
  }

  export function routeFor(choices, mode) {
    if (!choices.length || mode === "off") return "none";
    return choices.includes(mode) ? mode : "ask";
  }

export { activeMode, linkedDebrid };
