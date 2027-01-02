// Automatically prepare supported catalog hosts through the user's saved Debrid-Link
// account. A failed/offline service leaves the original source available.
import { createDebridLink } from './debridlink.js';
import { webURL } from './download-sources.js';

const HOSTERS = 'https://debrid-link.com/api/v2/downloader/hosts';
const HOST_TTL = 5 * 60e3;

function matchingHost(rows, host) {
  return rows.find(row => Array.isArray(row?.domains) && row.domains.some(value => {
    if (typeof value !== 'string') return false;
    const domain = value.toLowerCase();
    return /^[a-z0-9][a-z0-9.-]*\.[a-z0-9]+$/.test(domain) &&
      (host === domain || host.endsWith(`.${domain}`));
  }));
}

/** Respect an optional host size hint when present. */
function overLinkLimit(entry, sizeBytes) {
  const limit = entry.per_link_size_limit;
  return Number.isSafeInteger(limit) && limit > 0 && Number.isSafeInteger(sizeBytes) && sizeBytes > limit ? limit : 0;
}

/** Classify size refusals separately. */
const TOO_BIG = /size too big/i;

function createCatalogDebridLinkResolver({ http, refresh, getKey, fallback, now = Date.now,
  createClient = key => createDebridLink({ http, refresh, key }), log = message => console.log(message) }) {
  let cached = [], expires = 0;

  async function hosters(signal) {
    if (now() < expires) return cached;
    const response = await http.request(HOSTERS, { signal, maxBytes: 1024 * 1024 });
    if (response.status < 200 || response.status >= 300) throw new Error('Host list unavailable');
    const body = JSON.parse(await response.text());
    if (!body?.success || !Array.isArray(body.value)) throw new Error('Invalid host list');
    cached = body.value;
    expires = now() + HOST_TTL;
    return cached;
  }

  /** Reports the skip before the host's own resolver runs, since that one may throw to ask for the browser. */
  function skipped(release, context, skip) {
    context.onDebridLinkSkip?.(skip);
    return fallback.resolve(release, context);
  }

  async function resolve(release, context = {}) {
    const key = getKey();
    // Captured/manual links and split manifests retain their explicit route.
    if (release.altLink || !context.catalog || !key || context.directURL || release.manifestUrl ||
        release.headers && Object.keys(release.headers).length) return fallback.resolve(release, context);
    const url = release.browserUrl || release.url;
    let host, entry;
    try {
      host = webURL(url).host;
      entry = matchingHost(await hosters(context.signal), host);
      if (!entry) return fallback.resolve(release, context);
      if (!(Number(entry.status) >= 1)) {
        log(`[debridlink-auto] ${host} is offline at Debrid-Link; using the original source`);
        return skipped(release, context, { reason: 'offline', host });
      }
    } catch (error) {
      if (context.signal?.aborted || error.name === 'AbortError') throw error;
      // Back off after an outage instead of querying the API for every catalog row.
      cached = []; expires = now() + 30e3;
      log('[debridlink-auto] Host list unavailable; using the original source');
      return fallback.resolve(release, context);
    }
    const limitBytes = overLinkLimit(entry, release.sizeBytes);
    if (limitBytes) {
      log(`[debridlink-auto] ${host} links are limited to ${limitBytes} bytes at Debrid-Link and this file is ${release.sizeBytes}; using the original source`);
      return skipped(release, context, { reason: 'size', host, limitBytes });
    }
    let reason = 'failed';
    try {
      log(`[debridlink-auto] Preparing ${host} through Debrid-Link`);
      context.onProgress?.({ service: 'Debrid-Link', progress: 0 });
      const prepared = await createClient(key).prepare(url, {
        signal: context.signal,
        onProgress: report => context.onProgress?.({ ...report, service: 'Debrid-Link' }),
      });
      // Validate the result without changing the catalog release, its identity,
      // archive password, hashes, or the selected storage location.
      webURL(prepared.url);
      log(`[debridlink-auto] ${host} converted through Debrid-Link`);
      return { url: prepared.url, rejectHtml: true, viaDebridLink: true,
        ...(Number.isSafeInteger(prepared.sizeBytes) && prepared.sizeBytes > 0
          ? { expectedBytes: prepared.sizeBytes } : {}) };
    } catch (error) {
      if (context.signal?.aborted || error.name === 'AbortError') throw error;
      // Never log API errors/URLs here: their text can contain the user's key.
      if (TOO_BIG.test(error?.message || '')) reason = 'size';
      log(`[debridlink-auto] Conversion failed for ${host}${reason === 'size' ? ' (file too big)' : ''}; using the original source`);
    } finally {
      context.onProgress?.(null);
    }
    return skipped(release, context, { reason, host });
  }

  return { resolve };
}

export { createCatalogDebridLinkResolver, matchingHost };
