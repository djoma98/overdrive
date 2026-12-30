// TorBox (issue #20): a magnet or a link another host refuses is handed to TorBox's API, which
// fetches it on its own servers and then gives a direct link to the file, which the normal queue
// downloads. TorBox keeps what it fetched, so pasting the same magnet again is instant.
//
// The API key is the user's own, saved on the console (download-services.js); nothing is sent
// anywhere else. Every call answers { success, error, detail, data }; only data is returned.

import { linkInput } from './link-download.js';
import { CLOUD, cloudURL } from './torbox-cloud.js';
import { webURL } from './download-sources.js';

  var API = "https://api.torbox.app";
  var TORRENTS = "/v1/api/torrents";
  var WEB = "/v1/api/webdl";
  // A cached file is ready in a second or two; one TorBox has to fetch waits this long with no progress,
  // then the user can add it again later (TorBox keeps fetching it in the meantime).
  var WAIT_MS = 30 * 60e3;
  var FIRST_MS = 2e3;
  var THEN_MS = 5e3;
  // The account's list: what one answer holds, how many are asked for, and the longest answer taken.
  var PAGE = 200;
  var PAGES = 5;
  var LIST_BYTES = 4 * 1024 * 1024;
  // Checks in a row that may go unanswered before the wait gives up.
  var MISSES = 6;
  // How long an item TorBox just made may be missing from its list.
  var UNLISTED_MS = 6e4;

  // Looks at the account's list for a request whose answer never came, before giving it up.
  var LOOKS = 6;
  // Those requests, so that Retry looks for them before asking again. Only in memory.
  var unconfirmed = /* @__PURE__ */ new Set();

  var FAILED = /^(error|failed|missingfiles|uploaderror|downloaderror)$/i;

  // The plan, not the key: TorBox answers this with HTTP 403, the same code as a refused key.
  function planRestricted(json) {
    const text = `${json?.error || ""} ${json?.detail || ""}`;
    return /PLAN_RESTRICTED|not available on your plan/i.test(text);
  }

  function message(json, status) {
    const detail = json && typeof json.detail === "string" ? json.detail.trim() : "";
    const error = json && typeof json.error === "string" ? json.error : "";
    if (/BAD_TOKEN|AUTH_ERROR|BAD_API_KEY|INVALID_TOKEN/i.test(error + detail))
      return "TorBox rejected the API key. Enter it again in the download settings.";
    // A free plan gets 403 PLAN_RESTRICTED_FEATURE from webdl (found on the console, 2026-10-27):
    // the key is good, so asking for it again would send the player in a circle.
    if (planRestricted(json))
      return "TorBox's web downloads need a paid plan. Upgrade the account or use another source.";
    if (/TOO_MANY|RATE_LIMIT/i.test(error + detail)) return "TorBox is rate limiting the key. Try again in a minute.";
    return detail || (error ? `TorBox: ${error}.` : `TorBox answered HTTP ${status}.`);
  }

  // The torrent or web download an answer names, whatever the endpoint calls it.
  function createdId(kind, data) {
    const item = Array.isArray(data) ? data[0] : data;
    if (!item || typeof item !== "object") return null;
    const id = kind === "torrent" ? item.torrent_id ?? item.id : item.web_id ?? item.webdownload_id ?? item.id;
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  function listItem(kind, data) {
    const item = Array.isArray(data) ? data.find((entry) => entry && (entry.id ?? entry.torrent_id ?? entry.web_id)) ?? data[0] : data;
    return item && typeof item === "object" ? item : null;
  }

  // Whether the item is fetched and ready: TorBox's own flag, its state, or full progress.
  function ready(item) {
    if (!item) return false;
    if (item.download_present === true) return true;
    // Fetched but still being moved to where it is served from: no link works yet.
    if (item.download_present === false && item.download_finished === true) return false;
    if (item.download_finished === true) return true;
    if (typeof item.download_state === "string" && /^(cached|completed|uploading)$/i.test(item.download_state)) return true;
    return Number(item.progress) >= 1 && Number(item.size) > 0;
  }

  function failed(item) {
    if (!item) return "";
    const state = String(item.download_state ?? "");
    if (!FAILED.test(state)) return "";
    return `TorBox could not fetch it (${state.toLowerCase()}).`;
  }

  // The account's item a link or magnet made: by the address it came from, or by the torrent's hash.
  function madeFrom(parsed, items) {
    const address = (value) => {
      try {
        // Without the fragment, which never leaves a browser.
        const text = String(value ?? "").trim().split("#")[0];
        const { origin, path } = webURL(text);
        return origin.toLowerCase() + path.replace(/\/$/, "");
      } catch {
        return "";
      }
    };
    const same = parsed.kind === "magnet"
      ? (item) => Boolean(parsed.hash) && String(item.hash ?? "").toLowerCase() === parsed.hash.toLowerCase()
      : (item) => address(item.original_url) !== "" && address(item.original_url) === address(parsed.value);
    return items.filter((item) => item && Number.isSafeInteger(item.id) && same(item) && !failed(item) && !/expired/i.test(String(item.download_state ?? "")))
      .sort((a, b) => b.id - a.id)[0] ?? null;
  }

  // The file to download: the largest one, so a release's own .nfo or sample is passed over.
  function pickFile(files) {
    if (!Array.isArray(files)) return null;
    let best = null;
    for (const file of files) {
      if (!file || !Number.isSafeInteger(file.id)) continue;
      const size = Number(file.size) || 0;
      if (!best || size > (Number(best.size) || 0)) best = file;
    }
    return best;
  }

  function baseName(value) {
    const text = String(value ?? "");
    const cut = text.slice(text.lastIndexOf("/") + 1);
    return cut || text;
  }

  // PS5 React exposes Date.now but no Date.parse or Date constructor.
  // Treat timestamps without a zone as UTC. Bad dates must never hide a download.
  function addedTime(value) {
    if (typeof value === "number" || (typeof value === "string" && /^[0-9]{10,13}$/.test(value))) {
      const stamp = Number(value);
      return Number.isSafeInteger(stamp) && stamp > 0 ? (stamp < 1e11 ? stamp * 1000 : stamp) : 0;
    }
    if (typeof value !== "string") return 0;
    const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d+))?(?:Z|([+-])(\d\d):?(\d\d))?$/i.exec(value.trim());
    if (!m) return 0;
    const year = +m[1], month = +m[2], day = +m[3], hour = +m[4], minute = +m[5], second = +m[6];
    const zh = Number(m[9] || 0), zm = Number(m[10] || 0);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const months = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (year < 1970 || month < 1 || month > 12 || day < 1 || day > months[month-1] ||
        hour > 23 || minute > 59 || second > 59 || zh > 23 || zm > 59) return 0;
    const leaps = y => Math.floor(y/4) - Math.floor(y/100) + Math.floor(y/400);
    let days = (year-1970)*365 + leaps(year-1) - leaps(1969) + day-1;
    for (let i = 0; i < month-1; i++) days += months[i];
    const offset = (m[8] === "-" ? -1 : 1) * (zh*60 + zm);
    const ms = Number(((m[7] || "") + "000").slice(0,3));
    return (((days*24 + hour)*60 + minute - offset)*60 + second)*1000 + ms;
  }

  function createTorbox({ http, key, wait = (ms) => new Promise((resolve2) => setTimeout(resolve2, ms)), now = Date.now, timeoutMs = WAIT_MS }) {
    if (!key) throw new Error("TorBox is not set up.");

    async function call(path, { method = "GET", form, signal, maxBytes = 1024 * 1024 } = {}) {
      const response = await http.request(API + path, {
        method, followRedirects: false,
        signal,
        maxBytes,
        headers: {
          Authorization: `Bearer ${key}`,
          ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {})
        },
        ...(form ? { body: form } : {})
      }).catch((error) => {
        throw Object.assign(error, { unanswered: true });
      });
      const text = await response.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
      }
      if (!response.ok || json?.success === false) {
        const reason = ["UNSUPPORTED_SITE", "PLAN_RESTRICTED", "DOWNLOAD_NOT_FOUND", "TOO_MANY_REQUESTS"].includes(json?.error) ? json.error : "REQUEST_FAILED";
        console.log(`[torbox] ${path.split("?")[0]}: HTTP ${response.status} ${reason}`);
      }
      // Whatever the body says, these two are the key — unless the plan is the one refusing it.
      if (response.status === 401 || response.status === 403)
        throw new Error(planRestricted(json) ? message(json, response.status)
          : "TorBox rejected the API key. Enter it again in the download settings.");
      // Its servers being busy for a moment says nothing about the file: the wait goes on (fetched).
      if (response.status === 429 || response.status >= 500) throw Object.assign(new Error(message(json, response.status)), { passing: true, unsure: response.status >= 500 && !json?.error });
      if (!json || typeof json !== "object") throw new Error(`TorBox answered HTTP ${response.status}.`);
      if (!json.success) throw new Error(message(json, response.status));
      return json.data;
    }

    // Adds the link or magnet: a magnet is a torrent, anything else a web download. Both answer
    // with the item's id, which the status and the download link are asked for by.
    async function create(input, { signal } = {}) {
      const parsed = linkInput(input);
      if (parsed.kind === "magnet") {
        const data = await call(`${TORRENTS}/createtorrent`, { method: "POST", form: `magnet=${encodeURIComponent(parsed.value)}`, signal });
        const id = createdId("torrent", data);
        if (!id) throw new Error("TorBox took the magnet but named no torrent.");
        return { kind: "torrent", id };
      }
      const data = await call(`${WEB}/createwebdownload`, { method: "POST", form: `link=${encodeURIComponent(parsed.value)}`, signal });
      const id = createdId("web", data);
      if (!id) throw new Error("TorBox took the link but named no download.");
      return { kind: "web", id };
    }

    // Adds the input once. When the answer is lost TorBox may have taken it all the same, so the
    // account's list is asked instead of sending it again; only a later Retry sends it again, and
    // only after another look.
    async function added(input, { signal } = {}) {
      const parsed = linkInput(input);
      const kind = parsed.kind === "magnet" ? "torrent" : "web";
      const mark = `${key} ${parsed.value}`;
      const look = async () => {
        const item = madeFrom(parsed, await rows(kind, signal));
        if (!item) return null;
        unconfirmed.delete(mark);
        console.log(`[torbox] ${kind} ${item.id} found in the account; its answer had been lost`);
        return { kind, id: item.id };
      };
      if (unconfirmed.has(mark)) {
        const found = await look();
        if (found) return found;
      }
      try {
        const created = await create(input, { signal });
        unconfirmed.delete(mark);
        return created;
      } catch (error) {
        if (signal?.aborted || error.name === "AbortError" || !(error.unanswered || error.unsure)) throw error;
        unconfirmed.add(mark);
        console.log(`[torbox] no answer to the request; looking for it in the account`);
        for (let turn = 0; turn < LOOKS; turn++) {
          await wait(turn ? THEN_MS : FIRST_MS);
          if (signal?.aborted) throw new Error("Cancelled.");
          try {
            const found = await look();
            if (found) return found;
          } catch (failure) {
            if (signal?.aborted || failure.name === "AbortError" || !(failure.passing || failure.unanswered)) throw failure;
          }
        }
        throw error;
      }
    }

    // Asked past TorBox's cache, whose copy may be older than the item itself.
    async function status({ kind, id }, { signal, maxBytes } = {}) {
      const data = await call(`/v1/api/${CLOUD[kind].path}/mylist?bypass_cache=true&id=${id}`, { signal, maxBytes });
      return listItem(kind, data);
    }

    // Waits until TorBox has the file, reporting progress as a fraction of the item's size.
    async function fetched(created, { onProgress, signal } = {}) {
      let end = now() + timeoutMs;
      let pause = FIRST_MS;
      let reached = -1;
      let missed = 0;
      let unlisted = 0;
      for (;;) {
        let item;
        try {
          item = await status(created, { signal });
          missed = 0;
        } catch (error) {
          // A dropped connection or a busy server: the file is still being fetched over there.
          if (signal?.aborted || error.name === "AbortError" || !(error.passing || error.unanswered) || ++missed > MISSES) throw error;
          await wait(THEN_MS);
          continue;
        }
        if (!item) {
          if (signal?.aborted) throw new Error("Cancelled.");
          if (!unlisted) console.log(`[torbox] ${created.kind} ${created.id} is not in the account's list yet`);
          unlisted ||= now() + UNLISTED_MS;
          if (now() >= unlisted) throw new Error("TorBox does not list the download any more.");
          await wait(THEN_MS);
          continue;
        }
        unlisted = 0;
        const failure = failed(item);
        if (failure) throw new Error(failure);
        if (ready(item) && pickFile(item.files)) return item;
        const progress = Number(item.progress) || 0;
        if (progress > reached) {
          reached = progress;
          end = now() + timeoutMs;
        }
        if (onProgress) onProgress({ progress, state: String(item.download_state ?? "") });
        if (signal?.aborted) throw new Error("Cancelled.");
        if (now() >= end)
          throw new Error("TorBox is still fetching it. Add it again later: TorBox keeps working on it.");
        await wait(pause);
        pause = THEN_MS;
      }
    }

    // The direct link to one file, valid for a few hours and carrying the key.
    async function link({ kind, id }, file, { signal } = {}) {
      const query3 = `${CLOUD[kind].id}=${id}`;
      const data = await call(`/v1/api/${CLOUD[kind].path}/requestdl?token=${encodeURIComponent(key)}&${query3}&file_id=${file.id}`, { signal });
      if (typeof data !== "string" || !/^https?:\/\//.test(data)) throw new Error("TorBox gave no download link for the file.");
      return data;
    }

    /** Hands the input to TorBox and waits for the file; resolves to what addLink() needs. */
    async function prepare(input, { onProgress, signal, queueReference = false } = {}) {
      const created = await added(input, { signal });
      console.log(`[torbox] added ${created.kind} ${created.id}; waiting for the file`);
      const item = await fetched(created, { onProgress, signal });
      const file = pickFile(item.files);
      if (queueReference) return { reference: cloudURL(created, file), filename: baseName(file.short_name || file.name), sizeBytes: Number(file.size) || 0 };
      const url = await link(created, file, { signal });
      const filename = baseName(file.short_name || file.name);
      return { url, filename, sizeBytes: Number(file.size) || 0 };
    }

    async function rows(kind, signal) {
      const items = [];
      for (let page = 0; page < PAGES; page++) {
        // Without their files: a season of torrents would not fit in one answer.
        const data = await call(`/v1/api/${CLOUD[kind].path}/mylist?bypass_cache=true&files=false&offset=${page * PAGE}&limit=${PAGE}`, { signal, maxBytes: LIST_BYTES });
        if (!Array.isArray(data)) throw new Error("Invalid TorBox list response.");
        const found = data;
        items.push(...found);
        if (found.length < PAGE) break;
      }
      return items;
    }

    const cloudTypes = { web: "webdl", torrent: "torrent", usenet: "usenet" };
    function numeric(value) {
      if (typeof value === "string" && /^[0-9]+$/.test(value)) value = Number(value);
      return Number.isSafeInteger(value) && value >= 0 ? value : null;
    }

    function entry(kind, row) {
      const id = numeric(row?.id ?? row?.[CLOUD[kind].id] ?? row?.webdownload_id);
      if (id === null) throw new Error("TorBox returned an invalid download ID.");
      const state = String(row.download_state || "").trim();
      const unavailable = /^(failed|expired|missing|reported missing|error|deleted|uploaderror|downloaderror)/i.test(state);
      const available = !unavailable && row.download_present !== false && ready(row);
      return {kind, id, name: String(row.name || row.filename || id), sizeBytes: Number(row.size) || 0,
        added: addedTime(row.created_at), available,
        state: available ? "Ready" : unavailable ? state : row.download_present === false ? "Unavailable" : state || "Checking"};
    }

    function ordered(items) {
      const seen = new Set();
      return items.filter(item => {
        const key = item.kind + ":" + item.id;
        return !seen.has(key) && seen.add(key);
      }).sort((a,b) => b.added - a.added);
    }

    async function separate(types, signal) {
      const answers = await Promise.all(types.map(async kind => {
        try { return {kind, items: (await rows(kind, signal)).map(row => entry(kind,row))}; }
        catch (error) {
          if (signal?.aborted || error.name === "AbortError") throw error;
          const reason = error instanceof TypeError ? "response processing failed" :
            /rate limit/i.test(error.message) ? "rate limited" :
            /rejected the API key/.test(error.message) ? "check account pairing" :
            /paid plan/.test(error.message) ? "plan restriction" :
            /invalid/i.test(error.message) ? "unexpected response" : "request failed";
          return {kind,error,reason};
        }
      }));
      if (answers.every(a => a.error)) {
        const first = answers[0];
        if (first.error instanceof TypeError) throw new Error("TorBox " + first.kind + " list processing failed.");
        throw first.error;
      }
      const missing = answers.filter(a => a.error).map(a => a.kind + " (" + a.reason + ")");
      return {items: ordered(answers.flatMap(a => a.items || [])),
        warning: missing.length ? "Could not load TorBox " + missing.join(", ") + ". Retry to refresh." : ""};
    }

    // Keep the ready-only interface for existing callers.
    async function cloud({signal} = {}) {
      const result = await separate(Object.keys(CLOUD),signal);
      return result.items.filter(item => item.available);
    }

    async function dashboard({signal, kind = "all", offset = 0} = {}) {
      const limit = 50;
      const types = kind === "all" ? Object.keys(CLOUD) : [kind];
      const filter = kind === "all" ? "" : "&type=" + cloudTypes[kind];
      try {
        const data = await call("/v1/api/downloads/mylist?files=false&limit=" + limit + "&offset=" + offset + filter,
          {signal,maxBytes: LIST_BYTES});
        if (!Array.isArray(data)) throw new Error("Invalid TorBox download list.");
        if (data.length || offset) {
          const items = data.map(row => {
            const type = types.find(k => cloudTypes[k] === row.download_type);
            if (!type) throw new Error("Unknown TorBox download type.");
            return entry(type,row);
          });
          return {items:ordered(items),more:data.length === limit,warning:""};
        }
      } catch (error) {
        if (signal?.aborted || error.name === "AbortError" || error.passing || /rejected the API key|rate limiting/.test(error.message)) throw error;
      }
      const result = await separate(types,signal);
      return {items:result.items.slice(offset,offset+limit),more:result.items.length > offset+limit,warning:result.warning};
    }

    /** The files of one of the account's items, by name. */
    async function cloudFiles(item, { signal } = {}) {
      let found;
      try {
        found = await call("/v1/api/" + CLOUD[item.kind].path + "/myitem?id=" + item.id + "&files=true", {signal,maxBytes:LIST_BYTES});
      } catch (error) {
        if (signal?.aborted || error.name === "AbortError" || error.passing || /rejected the API key|rate limiting/.test(error.message)) throw error;
      }
      if (found?.download_present !== false && !Array.isArray(found?.files)) found = await status(item, { signal, maxBytes: LIST_BYTES });
      if (!found || (found.id != null && numeric(found.id) !== numeric(item.id))) throw new Error("TorBox file list does not match this download.");
      if (found.download_present === false || /^(expired|missing|reported missing|failed|deleted|error)/i.test(String(found.download_state || "")))
        throw new Error("TorBox says this file is unavailable. Refresh to check again.");
      if (item.available === false && !ready(found)) throw new Error("TorBox has not marked this file ready yet.");
      return (Array.isArray(found?.files) ? found.files : []).filter((file) => file && numeric(file.id) !== null)
        .map((file) => ({ id: numeric(file.id), name: baseName(file.short_name || file.name), sizeBytes: Number(file.size) || 0 }))
        .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    }

    return { create, status, prepare, cloud, dashboard, cloudFiles, link };
  }

export { baseName, createTorbox, createdId, pickFile, ready };
