import { isDlc, isPatchOnly } from '../state/release-sets.js';

export function contentKind(row) {
  const label = row.label || '';
  const category = String(row.category || '').toLowerCase();
  if (row.bbAddon && ['dlc','backport','fix'].includes(category)) return category;
  if (category === 'backport' || category === 'unlock' || isPatchOnly(row) ||
      /\b(?:back[ -]*ports?|unlock(?:ed|er|s)?)\b/i.test(label)) return 'backport';
  if (category === 'dlc' || isDlc(row)) return 'dlc';
  if (category === 'fix' || category === 'update' || category === 'patch' ||
      (/\b(?:fix(?:es)?|update|patch)\b/i.test(label) && !/\b(?:game|base|full)\b/i.test(label))) return 'fix';
  return 'full';
}
// A mirror can inherit the size of its parent record. Never infer a file type from size alone.
export function needsReview(row, peers) {
  if (contentKind(row)!=='dlc') return false;
  const text=[row.label,row.bbFilename,row.filename].filter(Boolean).join(' ').replace(/[_\.]/g,' ');
  if (/\b(?:base game|full game|(?:base|game)\s*(?:\+|with|inclu?ding)\s*(?:all\s+)?dlcs?)\b/i.test(text)) return true;
  return Boolean(row.record && row.sizeBytes>=1073741824 && peers.some(other=>
    other.record===row.record && other.sizeBytes===row.sizeBytes &&
    (!row.version || !other.version || row.version===other.version) && contentKind(other)==='full'));
}
export function contentGroups(sections) {
  const peers=sections.flatMap(s=>s.items.map(item=>item.release));
  const groups = {full:[],dlc:[],backport:[],fix:[],review:[]};
  for (const {group,items} of sections) {
    if (group === 'unavailable') continue;
    for (const item of items) groups[needsReview(item.release,peers)? "review":contentKind(item.release)].push(item);
  }
  return Object.entries(groups).filter(([,items])=>items.length).map(([group,items])=>({group,items}));
}
