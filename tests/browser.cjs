const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

async function localPage(t, folder) {
  const root = path.resolve(folder);
  const browser = await chromium.launch({ channel: process.env.SMOKE_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://demo.test') return route.abort();
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
  });
  return page;
}

test('camera denial, recovery, switching and late grants', async t => {
  const page = await localPage(t, '.');
  await page.addInitScript(() => {
    const calls = window.calls = [];
    window.tracksStopped = 0;
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      async getUserMedia({video}) {
        calls.push(video.facingMode.ideal);
        if (calls.length === 1) throw new DOMException('Denied', 'NotAllowedError');
        const stream = new MediaStream();
        stream.getTracks = () => [{ stop() { window.tracksStopped++; } }];
        if (calls.length === 3) await new Promise(resolve => { window.releaseGrant = resolve; });
        return stream;
      }
    }});
  });
  await page.goto('https://demo.test/index.html');
  await page.waitForSelector('#camera-status-overlay', { state: 'visible' });
  await page.evaluate(() => document.querySelector('#btn-retry-camera').click());
  await page.waitForFunction(() => document.querySelector('video').srcObject !== null);
  await page.evaluate(() => document.querySelector('#btn-camera-flip').click());
  await page.waitForFunction(() => !!window.releaseGrant);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    window.releaseGrant();
  });
  await page.waitForFunction(() => window.tracksStopped === 2);
  assert.equal(await page.evaluate(() => document.querySelector('video').srcObject), null);
  const calls = await page.evaluate(() => window.calls);
  assert.notEqual(calls[1], calls[2]);
});

test('narrow camera fallback works without external styles or icon fonts', async t => {
  const page = await localPage(t, '.');
  await page.setViewportSize({ width: 320, height: 600 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError'); } }
  }));
  await page.goto('https://demo.test/index.html');
  await page.waitForSelector('#camera-status-overlay', { state: 'visible' });
  assert.equal(await page.locator('.header-right svg').count(), 4);
  assert.ok(await page.locator('.picta-header').evaluate(el => el.scrollWidth <= el.clientWidth));
  const voice = page.locator('#btn-tts-toggle');
  await voice.click();
  assert.equal(await voice.getAttribute('aria-pressed'), 'false');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.status-actions [data-pick-photo]').press('Enter')
  ]);
  assert.equal(chooser.isMultiple(), false);
  await page.locator('#btn-use-sample-plate').click();
  await page.waitForSelector('#camera-status-overlay', { state: 'hidden' });
});

test('blocked storage keeps the camera fallback usable and reports failed saves', async t => {
  const page = await localPage(t, '.');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Disabled', 'SecurityError'); }
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError'); } }
    });
  });
  await page.goto('https://demo.test/index.html');
  await page.locator('#btn-use-sample-plate').click();
  await page.locator('#btn-shutter').press('Enter');
  assert.match(await page.locator('#toast-container').innerText(), /Photo not saved/);
  await page.goto('https://demo.test/Pages/Settings-Tab.html');
  assert.ok(await page.locator('#preference-status').isVisible());
  assert.ok(await page.locator('#switch-tts').isDisabled());
  await page.goto('https://demo.test/Pages/History-Tab.html');
  assert.match(await page.locator('#history-status').innerText(), /could not be read/);
  assert.ok(await page.locator('#btn-clear-all').isDisabled());
  assert.deepEqual(errors, []);
});

test('cannot capture a hidden sample, a missing frame or overwrite unreadable history', async t => {
  const page = await localPage(t, '.');
  await page.addInitScript(() => {
    localStorage.setItem('picta_snapshots', 'invalid');
    let denied = true;
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      async getUserMedia() {
        if (denied) {
          denied = false;
          throw new DOMException('Denied', 'NotAllowedError');
        }
        return new MediaStream();
      }
    }});
  });
  await page.goto('https://demo.test/index.html');
  const capture = page.locator('#btn-shutter');
  const notices = page.locator('#toast-container');
  await page.waitForSelector('#camera-status-overlay', { state: 'visible' });
  await capture.press('Enter');
  assert.match(await notices.innerText(), /Choose a photo/);
  await page.locator('#btn-retry-camera').click();
  await page.waitForSelector('#camera-status-overlay', { state: 'hidden' });
  await capture.press('Enter');
  assert.match(await notices.innerText(), /Waiting for a camera image/);
  await page.locator('#btn-sample-image').click();
  await capture.press('Enter');
  assert.match(await notices.innerText(), /Photo not saved/);
  assert.equal(await page.evaluate(() => localStorage.getItem('picta_snapshots')), 'invalid');
});

test('a late image decode cannot replace a newer photo or a sample plate', async t => {
  const page = await localPage(t, '.');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError'); } }
    });
    // Finish the first decode only after the next choice has already rendered.
    const NativeImage = window.Image;
    window.Image = function () {
      const image = new NativeImage();
      if (!window.finishPhoto) {
        image.addEventListener('load', event => {
          event.stopImmediatePropagation();
          window.finishPhoto = () => image.onload(event);
        }, { once: true });
      }
      return image;
    };
  });
  await page.goto('https://demo.test/index.html');
  await page.waitForSelector('#camera-status-overlay', { state: 'visible' });
  const input = page.locator('#file-upload-input');
  const photo = color => ({
    name: color + '.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12" fill="${color}"/></svg>`)
  });
  await input.setInputFiles(photo('red'));
  await page.waitForFunction(() => !!window.finishPhoto);
  await input.setInputFiles(photo('blue'));
  await page.waitForFunction(() => document.querySelector('#card-hex').textContent === '#0000FF');
  await page.evaluate(() => { window.finishPhoto(); delete window.finishPhoto; });
  assert.equal(await page.locator('#card-hex').innerText(), '#0000FF');
  await input.setInputFiles(photo('red'));
  await page.waitForFunction(() => !!window.finishPhoto);
  await page.locator('#btn-sample-image').click();
  const plate = await page.locator('#fallback-canvas').evaluate(el => el.width);
  await page.evaluate(() => window.finishPhoto());
  assert.equal(await page.locator('#fallback-canvas').evaluate(el => el.width), plate);
});

test('unreadable photos allow retry and clipboard fallback never announces a copy', async t => {
  const page = await localPage(t, '.');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError'); } }
    });
  });
  await page.goto('https://demo.test/index.html');
  await page.locator('#btn-use-sample-plate').click();
  const input = page.locator('#file-upload-input');
  const broken = { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('invalid') };
  await input.setInputFiles(broken);
  const notices = page.locator('#toast-container');
  await notices.getByText(/Could not open/).waitFor();
  assert.equal(await input.inputValue(), '');
  assert.ok(await page.locator('#fallback-canvas').isVisible());
  await page.locator('#card-hex').click();
  assert.doesNotMatch(await notices.innerText(), /Copied/);
  assert.match(await notices.innerText(), /HEX: #[0-9A-F]{6}/);
});

test('deleting one legacy snapshot with duplicate IDs keeps its sibling and keyboard focus', async t => {
  const page = await localPage(t, '.');
  await page.addInitScript(() => {
    localStorage.setItem('picta_snapshots', JSON.stringify([
      {id: 'fixture', filterLabel: 'first'}, {id: 'fixture', filterLabel: 'second'}
    ]));
  });
  await page.goto('https://demo.test/Pages/History-Tab.html');
  await page.locator('.btn-delete').first().press('Enter');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('picta_snapshots'))), [
    {id: 'fixture', filterLabel: 'second'}
  ]);
  assert.equal(await page.locator('.btn-delete:focus').count(), 1);
  await page.evaluate(() => localStorage.setItem('picta_snapshots', JSON.stringify([{id: 'new'}])));
  await page.locator('.btn-delete').press('Enter');
  assert.match(await page.locator('#history-status').innerText(), /History changed/);
  assert.equal(await page.locator('.snapshot-card').getAttribute('data-id'), 'new');
});
