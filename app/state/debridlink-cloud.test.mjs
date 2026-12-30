import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const { createDebridLink } = await import('./debridlink.js');
const { cloudFile, cloudURL, isSplit, shownFiles } = await import('./debridlink-cloud.js');
const { addLink } = await import('./link-download.js');
const { createCatalogDebridResolver } = await import('./catalog-debrid.js');
const { createDownloadQueue } = await import('./download-queue.js');

test('queue references store only IDs and reject invalid IDs',()=>{
  const ref=cloudURL({kind:'torrent',id:'abc'},{id:'abc-1'});
  assert.deepEqual(cloudFile(ref),{kind:'torrent',id:'abc',fileId:'abc-1'});
  assert.throws(()=>cloudURL({kind:'web',id:'../url'},{id:'x'}));
  assert.equal(cloudFile(ref+'?token=secret'),null);
  assert.equal(isSplit([{name:'a.001'},{name:'a.002'}]),true);
  assert.equal(shownFiles([{name:'readme.txt'},{name:'game.zip'}]).length,1);
});
function world(outcomes) {
  const files = new Map(), transfers = [];
  let links = 0;
  const calls=[];
  const http={async request(url){
    calls.push(url);
    return {status:200,text:async()=>JSON.stringify({success:true,value:[{id:'5',files:[
      {id:'5-2',downloadPercent:100,downloadUrl:'https://store.debrid.link/'+ ++links +'/game.zip?token=signed'}]}]})};
  }};
  const never = { resolve: async () => assert.fail('not the source\'s resolver') };
  const queue = createDownloadQueue({
    fs: { exists: path => files.has(path) || path === '/data', stat: path => path === '/data' ? { isDirectory: true, device: 1, inode: 1, modified: 0 } : files.has(path) ? { isFile: true, size: 900, modified: 0 } : null,
      diskUsage: () => ({ free: 1024 ** 4 }), mkdir() {}, writeFile: (path, data) => files.set(path, data), readFile: path => files.get(path) ?? '',
      rename: (from, to) => { files.set(to, files.get(from)); files.delete(from); }, readDir: () => [], removeAsync: async path => files.delete(path) },
    dataDir: '/data', platform: 'desktop', http,
    sources: createCatalogDebridResolver({ http, getSettings: () => ({ debridlink: 'tb-key' }), hosts: {}, automatic: never, direct: never, log() {} }),
    downloads: { enqueue(options) {
      transfers.push(options);
      const failure = outcomes.shift();
      if (!failure) files.set(options.destination, 'file');
      return { done: failure ? Promise.reject(new Error(failure)) : Promise.resolve({ written: 900 }), subscribe: () => () => {}, cancel() {} };
    } },
    formats: { artifact: (entry, root) => ({ directory: root + '/homebrew', destination: root + '/homebrew/' + entry.filename, nextAction: 'shadowmount' }) },
    notifications: { show() {} }, power: { keepAwake() {} }
  });
  const url = cloudURL({ kind: 'torrent', id: '5' }, { id: '5-2' });
  const add = () => addLink(queue, { url, filename: 'game.exfat', sizeBytes: 900, root: '/data' }, { streamMode: 'here' });
  const settled = async () => {
    for (let n = 0; n < 300; n++) {
      const job = queue.snapshot()[0];
      if (['downloaded', 'failed', 'awaiting-browser'].includes(job?.state)) return job;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.fail('still ' + queue.snapshot()[0]?.state);
  };
  return { queue, add, settled, transfers, files, calls };
}
const DENIED = 'provider denied the file; link expired or browser verification required (HTTP 403)';

test('a file of the account downloads, and picking it twice is one download', async () => {
  const { add, queue, settled, transfers } = world([]);
  assert.equal(add(), add());
  const job = await settled();
  assert.equal(job.state, 'downloaded');
  assert.equal(queue.snapshot().length, 1);
  assert.match(transfers[0].url, /debrid\.link\/1\//);
  assert.ok(!JSON.stringify(job).includes('tb-key'));
});

test('an expired link is asked for again, without the player', async () => {
  const { add, settled, transfers } = world([DENIED]);
  add();
  assert.equal((await settled()).state, 'downloaded');
  assert.equal(transfers.length, 2);
  assert.match(transfers[1].url, /debrid\.link\/2\//);
});

test('a file Debrid-Link no longer gives fails, and never opens a browser page', async () => {
  const { add, settled } = world([DENIED, DENIED, DENIED, DENIED]);
  add();
  const job = await settled();
  assert.equal(job.state, 'failed');
  assert.match(job.error, /HTTP 403/);
  assert.equal(job.browserUrl, undefined);
});
