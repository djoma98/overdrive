import { isDlcPack, isPatchOnly } from './release-sets.js';
const addon = row => row?.bbAddon === true && ['dlc','backport','fix'].includes(row.category);
// Keep the optional pack separate so nightly Overdrive overrides still take priority.
function key(url) {
  return String(url || "").split("#")[0].replace(/^https?:\/\/(?:www\.)?/i, "")
    .replace(/^(?:vik1ngfile\.site|vik1ngf1le\.online)\//i, "vikingfile.com/").replace(/\/$/, "");
}
function region(row) {
  const tag = /\b(EUR?|USA?|JPN?|ASIA)\b/i.exec(row.label || "");
  if (tag) return tag[1].toUpperCase().slice(0, 2);
  const prefix = /^(EP|UP|JP|HP)\d{4}-/.exec(row.filename || "");
  return prefix && ({EP:"EU", UP:"US", JP:"JP", HP:"AS"})[prefix[1]];
}
function compatible(base, row, title) {
  const local = region(base), extra = region(row);
  return (base.titleId || title) === title && base.platform !== "ps4" &&
    (!local || !extra || local === extra) &&
    (addon(row) || String(base.version || "").replace(/^v/i, "") === row.version);
}
export function withBlackBox(read) {
  return file => {
    const original = read(file);
    const match = /^data\/releases\/(PPSA\d{5})\.json$/.exec(file);
    if (!match) return original;
    const title = match[1];
    try {
      const extra = JSON.parse(read("data/releases/bb-" + title + ".json"));
      if (!Array.isArray(extra)) return original;
      const base = JSON.parse(original);
      const seen = new Set(), ids = new Set(), added = [];
      for (const r of base) {
        if (!isDlcPack(r) && !isPatchOnly(r)) {
          seen.add(key(r.url)); seen.add(key(r.browserUrl));
        }
        ids.add(r.id);
      }
      for (const row of extra) {
        if (!row || row.source !== "blackbox-extra" || row.titleId !== title || (!row.version && !addon(row)) ||
            !row.url || ids.has(row.id) || seen.has(key(row.url)) ||
            !base.some(r => compatible(r, row, title))) continue;
        added.push(row);
        ids.add(row.id); seen.add(key(row.url));
      }
      return added.length ? JSON.stringify(base.concat(added)) : original;
    } catch {
      return original;
    }
  };
}
