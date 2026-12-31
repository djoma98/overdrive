// ../pub-game-store/native/state/downloads.js
// reconstructed from the esbuild bundle in eboot.bin

import { getGame } from './catalog.js';
import { archiveAccount } from './archive-account.js';
import { vikingAccount, withVikingAccount } from './viking-account.js';
import { driveName, driveShortName } from './drive-names.js';
import { createDownloadQueue } from './download-queue.js';
import { createSourceResolver } from './download-sources.js';
import { createCatalogTorboxResolver } from './catalog-torbox.js';
import { activeMode, linkedDebrid } from './debrid.js';
import { createCatalogDebridLinkResolver } from './catalog-debridlink.js';
import { createCatalogDebridResolver } from './catalog-debrid.js';
import { createDebridHosts } from './debrid-hosts.js';
import { connectionLimit } from './connection-limit.js';
import { refreshLogin, debridlink, torbox, services } from './download-services.js';
import { createMockDownloadQueue } from './mock-download-queue.js';
import { consoleRoots } from './roots.js';
import { createShadowMountProbe } from './shadowmount.js';
import { createPkgHelper } from './pkg-helper.js';
import { Archives, BrowserCapture, DownloadFormats, Downloads, FileSystem, Http, Linking, Notifications, Packages, Platform, Power } from '@ps5-react/core';
import { titleDir } from './state-dir.js';
import { serviceAvailable,serviceClient,createServiceQueue } from './remote-service.js';

import {measure} from './lab-store.js';
  var instance;
  var mocked = () => Platform.OS !== "ps5" && FileSystem.exists(`${FileSystem.dataDir}/overdrive/mock-downloads`);
  var stateDir = Platform.OS === "ps5" ? `${titleDir()}/queue` : void 0;
  // The way the player chose for each download, over the automatic conversion of a job with no choice.
  var debridSources = (direct) => createCatalogDebridResolver({
    http: Http, refresh: refreshLogin, getSettings: services, hosts: createDebridHosts({ http: Http }), direct,
    automatic: automaticSources(direct)
  });

  function automaticSources(direct) {
    const sources = {
      torbox: createCatalogTorboxResolver({ http: Http, getKey: torbox, fallback: direct }),
      debridlink: createCatalogDebridLinkResolver({ http: Http, refresh: refreshLogin, getKey: debridlink, fallback: direct })
    };
    return { resolve(release, context) {
      const mode = activeMode();
      const linked = linkedDebrid();
      const id = mode === "ask" && linked.length === 1 ? linked[0] : mode;
      return (sources[id] || direct).resolve(release, context);
    } };
  }
  var downloadQueue = () => instance ?? (instance = serviceAvailable() ? createServiceQueue(serviceClient()) : mocked() ? createMockDownloadQueue() : measure(createDownloadQueue({
    fs: FileSystem,
    archives: Archives,
    downloads: Downloads,
    http: Http,
    formats: DownloadFormats,
    dataDir: FileSystem.dataDir,
    stateDir,
    platform: Platform.OS,
    background: Platform.isHeadless===true,
    notifications: Notifications,
    power: Power,
    linking: Linking,
    sources: debridSources(withVikingAccount(createSourceResolver({ http: Http }), vikingAccount)),
    packages: Packages,
    // On the PS5 the console's Downloads take a package from the helper payload, which outlives the app.
    helper: Platform.OS === "ps5" && typeof Packages.startHelper === "function" ? createPkgHelper({ packages: Packages, http: Http, fs: FileSystem, dir: "/data/ps5-react/PPSA99059/queue", log: "/data/ps5-react/PPSA99059/pkg-helper.log" }) : null,
    browserCapture: BrowserCapture,
    releasesOf: (id) => getGame(id)?.releases || [],
    archiveAuth: archiveAccount,
    vikingAuth: vikingAccount,
    maxConnections: connectionLimit
  })));
  var shadowMountUp = Platform.OS === "ps5" ? createShadowMountProbe({ http: Http, now: Date.now }) : async () => true;
  function freeBytes(root2) {
    try {
      return FileSystem.diskUsage(root2).free;
    } catch {
      return null;
    }
  }
  function storageRoots() {
    if (Platform.OS !== "ps5") return [FileSystem.dataDir];
    return consoleRoots(() => FileSystem.mounts());
  }

export { downloadQueue, driveName, driveShortName, freeBytes, shadowMountUp, storageRoots };
