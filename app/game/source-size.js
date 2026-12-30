// Keep rounded page text separate from authoritative file lengths.
export function byteCount(value) {
  if (typeof value === 'string' && /^\d{1,16}$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
const amount = /(?:^|[^\d.,])(\d{1,15}(?:[.,]\d{1,5})?)\s*([kmgt]i?b|bytes?|b)\b/i;
export function textBytes(value) {
  const match = amount.exec(String(value || ''));
  if (!match) return 0;
  const unit = match[2].toUpperCase();
  const power = 'KMGT'.indexOf(unit[0]) + 1;
  return byteCount(Math.round(Number(match[1].replace(',', '.')) * (unit.includes('I') ? 1024 : 1000) ** power));
}
export function pageBytes(html) {
  const body = String(html || '').slice(0,1048576);
  const raw = /(?:data-(?:scan-|file-)?size|data-bytes)\s*=\s*["'](\d{1,16})["']/i.exec(body);
  if (raw && byteCount(raw[1])) return {bytes:byteCount(raw[1])};
  const fields = [
    /(?:data-scan-size|data-file-size|data-size)\s*=\s*["']([^"']{1,60})["']/i,
    /(?:class|id)=["'][^"']{0,80}\b(?:file-size|size|filesize)\b[^"']{0,60}["'][^>]{0,100}>([^<]{1,80})</i,
    /<meta\s+name=["']description["']\s+content=["']([^"']{1,400})["']/i,
    /(?:file\s*size|<\/h1>)([\s\S]{0,230})/i
  ];
  for (const field of fields) {
    const raw = field.exec(body)?.[1];
    if (!raw) continue;
    const text = raw.replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ');
    const value = textBytes(text);
    if (value) return {approx:value};
  }
  return {};
}
export function measuredBytes(release, jobs) {
  if (!release?.id) return 0;
  for (const job of jobs || []) {
    const row = job.release;
    if (!row || row.id !== release.id || (job.requestedId && job.requestedId !== release.id)) continue;
    if (row.titleId && release.titleId && row.titleId !== release.titleId) continue;
    if ((row.browserUrl || row.url || row.manifestUrl) !== (release.browserUrl || release.url || release.manifestUrl)) continue;
    if ((row.parts?.length || 0) !== (release.parts?.length || 0)) continue;
    if (['failed','cancelled','canceled'].includes(job.state)) continue;
    if (job.fileTransferBytes) return byteCount(job.fileTransferBytes);
    if (['downloading','paused','pausing','file-downloaded'].includes(job.state) &&
        job.written > 0 && job.written <= job.total && job.phase !== 'extracting') return byteCount(job.total);
  }
  return 0;
}
export function sourceSize(row, measured, api, page) {
  const exact = byteCount(measured) || (!row.parts && (byteCount(api?.bytes) || byteCount(page?.bytes)));
  if (exact) return {bytes:exact, exact:true};
  const estimate = (!row.parts && byteCount(page?.approx)) || byteCount(row.sizeBytes) ||
    (!row.parts && textBytes(row.label)) || 0;
  return {bytes:estimate, exact:false};
}

export function sourceDetail(detail, size) {
  const fields = String(detail || '').split(/\s*·\s*/);
  return [...new Set(fields.filter(field => field &&
    !(size && /^\d+(?:[.,]\d+)?\s*(?:[kmgt]i?b|bytes?|b)$/i.test(field))))].join(' · ');
}
