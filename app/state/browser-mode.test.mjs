import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
test('PS5 build excludes the embedded browser and uses system pages for new and resumed jobs', () => {
  assert.equal(JSON.parse(read('app.json')).webBrowser, false);
  for (const path of ['game/useDownload.js', 'downloads/DownloadsScreen.jsx']) {
    assert.match(read(path), /\.openBrowser\(\w+\.id\)/);
    assert.doesNotMatch(read(path), /builtIn|browserCall|browser-mode/);
  }
  assert.doesNotMatch(read('downloads/BrowserCaptureDialog.jsx'), /PageBrowser/);
  assert.doesNotMatch(read('ui/SettingsScreen.jsx'), /useBrowserMode|setBrowserMode/);
  assert.match(read('state/downloads.js'), /linking:\s*Linking/);
});
