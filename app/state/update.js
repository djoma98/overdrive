// ../pub-game-store/native/state/update.js
// reconstructed from the esbuild bundle in eboot.bin

import { useEffect, useState } from 'react';
import { downloadQueue, storageRoots } from './downloads.js';
import { locateInstall } from './install-location.js';
import { stateDir } from './state-dir.js';
import { stopForUpdate } from './remote-service.js';
import { createUpdater } from './updater.js';
import { VERSION } from '../version.js';
import { Archives, Downloads, FileSystem, Http, Platform } from '@ps5-react/core';

  var TITLE = "PPSA99058";
  const FEEDS = [{ name: "fork", url: "https://api.github.com/repos/djoma98/overdrive/releases/latest" }];
  function location() {
    if (Platform.OS !== "ps5") return { installDir: `${FileSystem.dataDir}/homebrew/${TITLE}`, workDir: `${FileSystem.dataDir}/overdrive-update` };
    return locateInstall({ http: Http, fs: FileSystem, title: TITLE, roots: storageRoots });
  }
  function assetFor(install) {
    return Platform.OS === "ps5" && install.installDir && !install.image ? "Overdrive.zip" : null;
  }
  var updater;
  async function instance2() {
    if (updater) return updater;
    const install = await location();
    if (!assetFor(install)) return null;
    return updater = createUpdater({
      beforeSwap: stopForUpdate,
      http: Http,
      downloads: Downloads,
      archives: Archives,
      fs: FileSystem,
      version: VERSION,
      feeds: FEEDS,
      asset: assetFor(install),
      marker: `${stateDir()}/pending-image.json`,
      ...install
    });
  }
  var CHECK_DELAY_MS = 4e3;
  function useAvailableUpdate() {
    const [update, setUpdate] = (0, useState)(null);
    (0, useEffect)(() => {
      let active = true;
      const id = setTimeout(async () => {
        try {
          const current = await instance2();
          if (!current) return;
          await current.cleanup();
          const next = await current.check();
          if (active && next) setUpdate(next);
        } catch (error2) {
          console.log(`overdrive: update check failed: ${error2.message}`);
        }
      }, CHECK_DELAY_MS);
      return () => { active = false; clearTimeout(id); };
    }, []);
    return update;
  }
  async function installUpdate(update, onProgress) {
    try {
      await downloadQueue().yieldArchives?.();
    } catch (error2) {
      console.log(`[update] queue not yielded: ${error2.message}`);
    }
    const current = await instance2();
    if (!current) throw new Error("Install the folder build first.");
    if (downloadQueue().awake) throw new Error("Pause active downloads before updating.");
    return current.install(update, onProgress);
  }

export { installUpdate, useAvailableUpdate };
