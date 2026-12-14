import test from 'node:test';
import assert from 'node:assert/strict';
import { dimensions, preparePhoto, photoSlots, waitingPoller } from './lib/wash.mjs';

test('longest edge is capped without stretching, cropping or upscaling', () => {
  assert.deepEqual(dimensions(4032, 3024), [1600, 1200]);
  assert.deepEqual(dimensions(3024, 4032), [1200, 1600]);
  assert.deepEqual(dimensions(800, 500), [800, 500]);
  assert.throws(() => dimensions(0, 500));
});

test('native portrait decode, canvas JPEG, small image passthrough and failures', async t => {
  const urls = t.mock.method(URL, 'revokeObjectURL');
  const calls = [];
  let width = 3024;
  let encode = true;
  globalThis.Image = class {
    set src(url) {
      if (!width) return this.onerror(new Error('unsupported'));
      this.naturalWidth = width;
      this.naturalHeight = width * 4 / 3;
      this.onload();
    }
  };
  globalThis.document = { createElement: () => ({
    getContext: () => ({ fillRect() {}, drawImage(...args) { calls.push(args.slice(1)); } }),
    toBlob(cb, type, quality) {
      calls.push([type, quality]);
      cb(encode ? new Blob(['jpeg'], { type }) : null);
    },
  }) };
  t.after(() => { delete globalThis.Image; delete globalThis.document; });
  const small = new File(['small'], 'small.jpg', { type: 'image/jpeg' });
  const result = await preparePhoto(new File(['heic'], 'photo.heic', { type: 'image/heic' }));
  assert.equal(result.type, 'image/jpeg');
  assert.deepEqual(calls, [[0, 0, 1200, 1600], ['image/jpeg', 0.83]]);
  width = 300;
  assert.equal(await preparePhoto(small), small);
  width = 3000;
  encode = false;
  await assert.rejects(preparePhoto(small), /encoding failed/);
  width = 0;
  await assert.rejects(preparePhoto(small), /unsupported/);
  assert.equal(urls.mock.callCount(), 4);
});

test('two slots, stale retake completion, cancellation and stable preview cleanup', async t => {
  const revoke = t.mock.method(URL, 'revokeObjectURL');
  const slots = photoSlots();
  const old = Promise.withResolvers();
  const first = slots.capture(0, null, () => old.promise);
  const current = await slots.capture(0, new Blob(['new']), async file => file);
  const second = await slots.capture(1, new Blob(['other']), async file => file);
  old.resolve(new Blob(['stale']));
  assert.equal(await first, null);
  assert.equal(await current.file.text(), 'new');
  assert.notEqual(current.url, second.url);
  slots.clear(1);
  slots.dispose();
  assert.deepEqual(revoke.mock.calls.map(call => call.arguments[0]), [second.url, current.url]);
});

test('waiting poll stops during submission and resumes once without overlap', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const poll = waitingPoller();
  const wait = Promise.withResolvers();
  const fetch = t.mock.fn(async current => { await wait.promise; return current(); });
  const pause = poll(fetch);
  t.mock.timers.tick(15000);
  assert.equal(fetch.mock.callCount(), 1);
  pause();
  t.mock.timers.tick(15000);
  const stop = poll(fetch);
  assert.equal(fetch.mock.callCount(), 1);
  wait.resolve();
  assert.equal(await fetch.mock.calls[0].result, false);
  await Promise.resolve();
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(await fetch.mock.calls[1].result, true);
  t.mock.timers.tick(5000);
  assert.equal(fetch.mock.callCount(), 3);
  stop();
  await Promise.resolve();
  t.mock.timers.tick(15000);
  assert.equal(fetch.mock.callCount(), 3);
});
