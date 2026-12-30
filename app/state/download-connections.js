import { webURL } from './download-sources.js';

const DEBRID = ['tb-cdn.io', 'tb-cdn.st', 'tb-cdn.cx', 'tb-cdn.earth', 'torbox.app', 'debrid.link', 'debrid-link.com', 'debrid-link.fr'];

/** A new download's range size; a resumed one keeps the size its checkpoint was written with. */
const RANGE_BYTES = 4 * 1024 * 1024;
/** Start conservatively and avoid excessive small requests. */
const DEBRID_RANGE_BYTES = 128 * 1024 * 1024;

function onDomain(options, domains) {
  try {
    const { host } = webURL(options.url);
    return domains.some(domain => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

// Eight connections is a conservative starting point for this build.
function downloadConnections(options, viaDebrid = false) {
  return viaDebrid || onDomain(options, DEBRID) ? 8 : 64;
}

// What the package server opens for the console's own download: a host that counts requests is read as
// one long request (pkg_proxy.cpp, stream_loop).
function countsRequests(options, viaDebrid = false) {
  return viaDebrid || onDomain(options, DEBRID);
}

// 1.1.5 keeps the foreground provider policy while the service runs in the background.
function backgroundConnections(options, viaDebrid = false) {
  return downloadConnections(options, viaDebrid);
}

function freshRangeBytes(options, viaDebrid = false) {
  return viaDebrid || onDomain(options, DEBRID) ? DEBRID_RANGE_BYTES : RANGE_BYTES;
}

export { backgroundConnections, countsRequests, downloadConnections, freshRangeBytes };
