// A catalog source downloaded the way the player chose (DebridChoiceDialog): `debrid` on the job is
// the service they picked, or "none" for the source itself. A picked service that cannot do it says
// why, instead of quietly downloading some other way. A job with no choice (Overdrive Link, or one
// queued by an older version) keeps the automatic conversion, which falls back to the source.
import { DEBRID_NAMES, debridURL } from './debrid-hosts.js';
import { createTorbox } from './torbox.js';
import { cloudFile as torboxFile } from './torbox-cloud.js';
import { createDebridLink } from './debridlink.js';
import { cloudFile } from './debridlink-cloud.js';
import { formatBytes } from './size.js';
import { webURL } from './download-sources.js';

  var VIA = { torbox: "viaTorbox", debridlink: "viaDebridLink" };

  function createCatalogDebridResolver({ http, refresh, getSettings, hosts, automatic, direct, log = (message) => console.log(message),
    clients = {
      torbox: settings => createTorbox({ http, key: settings.torbox }),
      debridlink: (settings) => createDebridLink({ http, refresh, key: settings.debridlink })
    } }) {
    // A file of the player's own account: a fresh link for it, every time it is asked for.
    async function fromCloud(file, context, service) {
      const settings = getSettings();
      if (!settings[service]) throw new Error(`${DEBRID_NAMES[service]} is not linked to this console any more.`);
      const url = await clients[service](settings).link(file, { id: file.fileId }, { signal: context.signal });
      webURL(url);
      log(`[debrid] ${file.kind} ${file.id} file ${file.fileId}: new link from ${DEBRID_NAMES[service]}`);
      return { url, rejectHtml: true, [VIA[service]]: true };
    }
    async function resolve(release, context = {}) {
      const file = cloudFile(release.url);
      if (file) return fromCloud(file, context, "debridlink");
      const tb = torboxFile(release.url);
      if (tb) return fromCloud(tb, context, "torbox");
      const service = context.debrid;
      if (!service || !context.catalog) return automatic.resolve(release, context);
      const url = debridURL(release);
      if (service === "none" || context.directURL || !url) return direct.resolve(release, context);
      const name = DEBRID_NAMES[service];
      if (!name) throw new Error("Unknown debrid service.");
      const settings = getSettings();
      if (!settings[service]) throw new Error(`${name} is not linked to this console any more.`);
      const { state, host, limitBytes } = await hosts.check(service, url, release.sizeBytes, { signal: context.signal });
      if (state === "no") throw new Error(`${name} does not support ${host || "this source"}.`);
      if (state === "offline") throw new Error(`${name} cannot reach ${host} right now.`);
      if (state === "size") throw new Error(`${name} takes files up to ${formatBytes(limitBytes)} from ${host}, and this one is larger.`);
      try {
        log(`[debrid] preparing ${host} through ${name}`);
        context.onProgress?.({ service: name, progress: 0 });
        const prepared = await clients[service](settings).prepare(url, {
          signal: context.signal,
          onProgress: (report) => context.onProgress?.({ ...report, service: name })
        });
        webURL(prepared.url);
        log(`[debrid] ${host} ready through ${name}`);
        return {
          url: prepared.url, rejectHtml: true, [VIA[service]]: true,
          ...Number.isSafeInteger(prepared.sizeBytes) && prepared.sizeBytes > 0 ? { expectedBytes: prepared.sizeBytes } : {}
        };
      } catch (error) {
        if (context.signal?.aborted || error.name === "AbortError") throw error;
        // The error's text may quote the link: it goes to the screen, not to the log.
        log(`[debrid] ${name} did not prepare ${host}`);
        throw error;
      } finally {
        context.onProgress?.(null);
      }
    }
    return { resolve };
  }

export { createCatalogDebridResolver };
