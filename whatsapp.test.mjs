import test from 'node:test';
import assert from 'node:assert/strict';
import { pollInbox } from './lib/whatsapp.mjs';

test('polls immediately and every five seconds without overlapping, aborts on exit', async t => {
    let run;
    t.mock.method(globalThis, 'setInterval', (fn, delay) => {
        assert.equal(delay, 5000);
        run = fn;
    });
    const pending = Promise.withResolvers();
    const load = t.mock.fn(() => pending.promise);
    const errors = [];
    const stop = pollInbox(load, error => errors.push(error));
    await run();
    assert.equal(load.mock.callCount(), 1);
    pending.resolve();
    await pending.promise;
    await run();
    assert.equal(load.mock.callCount(), 2);
    stop();
    assert.ok(load.mock.calls[0].arguments[0].aborted);
    await run();
    assert.equal(load.mock.callCount(), 2);
    assert.deepEqual(errors, ['', '']);
});
