import assert from 'node:assert/strict';
import test from 'node:test';
import { backgroundConnections, downloadConnections, freshRangeBytes } from './download-connections.js';

test('new and saved Debrid-Link CDN URLs use eight connections, including pasted links', () => {
  for (const host of ['debrid.link', 'download.debrid.link', 'node.tb-cdn.io', 'node.tb-cdn.earth', 'torbox.app', 'nexus.latm.debrid.link', 'nexus.erth.debrid.link', 'cdn.debrid-link.com'])
    assert.equal(downloadConnections({ url: `https://${host}/file.zip` }), 8);
  assert.equal(downloadConnections({ url: 'https://future-cdn.example/file.zip' }, true), 8);
});

test('other hosts retain their policy and domain suffix spoofing cannot select Debrid-Link', () => {
  for (const host of ['node.real-debrid.com', 'github.com', 'debrid.link.example', 'notdebrid.link'])
    assert.equal(downloadConnections({ url: `https://${host}/file.zip` }), 64);
  assert.equal(downloadConnections({}), 64);
});

test('background downloads preserve the foreground provider policy', () => {
  for (const host of ['download.debrid.link', 'cdn.debrid-link.com', 'node.real-debrid.com', 'dl.premiumize.me', 'github.com', 'debrid.link.example', 'real-debrid.com.example'])
    assert.equal(backgroundConnections({url: `https://${host}/file.zip`}), downloadConnections({url: `https://${host}/file.zip`}));
  assert.equal(backgroundConnections({url: 'https://future-cdn.example/file.zip'}, true), 8);
  assert.equal(backgroundConnections({}), 64);
});

test('new Debrid-Link downloads ask for 128 MiB ranges, other hosts 4 MiB', () => {
  for (const host of ['download.debrid.link', 'store-028.wnam.debrid.link', 'cdn.debrid-link.com'])
    assert.equal(freshRangeBytes({ url: `https://${host}/file.pkg` }), 128 * 1024 * 1024);
  assert.equal(freshRangeBytes({ url: 'https://future-cdn.example/file.pkg' }, true), 128 * 1024 * 1024);
  for (const host of ['node.real-debrid.com', 'github.com', 'debrid.link.example'])
    assert.equal(freshRangeBytes({ url: `https://${host}/file.pkg` }), 4 * 1024 * 1024);
  assert.equal(freshRangeBytes({}), 4 * 1024 * 1024);
});
