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
export function contentGroups(sections) {
  const groups = {full:[],dlc:[],backport:[],fix:[]};
  for (const {group,items} of sections) {
    if (group === 'unavailable') continue;
    for (const item of items) groups[contentKind(item.release)].push(item);
  }
  return Object.entries(groups).filter(([,items])=>items.length).map(([group,items])=>({group,items}));
}
