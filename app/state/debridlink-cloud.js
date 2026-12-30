// Queue references contain stable IDs only. Resolve signed links at transfer time.
import { formatOf } from './link-download.js';

export function identifier(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(id)) throw new Error('Invalid Debrid-Link file ID.');
  return id;
}
function cloudURL({kind,id},file) {
  if (kind !== 'torrent' && kind !== 'web') throw new Error('Invalid Debrid-Link file type.');
  return 'https://debridlink.invalid/' + kind + '/' + identifier(id) + '/' + identifier(file.id);
}
function cloudFile(value) {
  const m = /^https:\/\/debridlink\.invalid\/(torrent|web)\/([a-zA-Z0-9_-]{1,160})\/([a-zA-Z0-9_-]{1,160})$/.exec(value);
  return m ? {kind:m[1], id:m[2], fileId:m[3]} : null;
}
  // The files worth showing of one item: its games and archives when it has any, without the notes
  // and checksums beside them; whatever there is otherwise.
  function shownFiles(files) {
    const known = files.filter((file) => formatOf(file.name) !== "binary");
    return known.length ? known : files;
  }

  var isVolume = (name) => /\.(?:part\d+\.rar|r\d{2,3}|z\d{2}|\d{3})$/i.test(String(name));
  /** Whether the files are the volumes of one archive, which the queue downloads but never joins. */
  var isSplit = (files) => files.filter((file) => isVolume(file.name)).length > 1;

export { cloudFile, cloudURL, isSplit, shownFiles };
