import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { transformSync } = require('next/dist/compiled/babel/core');
const { code } = transformSync(readFileSync(new URL('./middleware.js', import.meta.url), 'utf8'), {
    configFile: false, babelrc: false,
    plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
});
const exports = {};
runInNewContext(code, { exports, require, URL });
const { middleware } = exports;

function route(pathname, cookies) {
    return middleware({
        nextUrl: { pathname }, url: 'http://localhost' + pathname,
        cookies: { get: key => cookies[key] && { value: cookies[key] } },
    });
}

test('worker routes require their own cookie and stale cookies cannot block login', () => {
    assert.equal(route('/worker', { adminToken: 'mock' }).status, 307);
    assert.equal(route('/worker', { operationalManagerToken: 'mock' }).status, 307);
    assert.equal(route('/worker/login', { workerToken: 'stale' }).status, 200);
    assert.equal(route('/worker', { workerToken: 'present' }).status, 200);
    assert.equal(route('/admin', { adminToken: 'mock' }).status, 200);
});

test('role isolation, delayed 401, expiration, config and development fallback', async t => {
    const values = new Map(Object.entries({
        adminToken: 'admin', operationalManagerToken: 'ops', workerToken: 'old', worker: '{}',
    }));
    const redirects = [];
    const calls = [];
    const storage = { getItem: k => values.get(k) ?? null, removeItem: k => values.delete(k) };
    const props = {
        localStorage: storage, document: {},
        window: { location: { pathname: '/worker', replace: url => redirects.push(url) } },
        fetch: async (url, options) => {
            calls.push({ url, auth: options.headers.Authorization });
            return { status: 401, ok: false, json: async () => ({}) };
        },
    };
    for (const [key, value] of Object.entries(props)) {
        const old = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
        t.after(() => {
            if (old) Object.defineProperty(globalThis, key, old);
            else delete globalThis[key];
        });
    }
    for (const key of ['NEXT_PUBLIC_API_URL', 'NODE_ENV']) {
        const original = process.env[key];
        t.after(() => {
            if (original === undefined) delete process.env[key];
            else process.env[key] = original;
        });
    }
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.NODE_ENV = 'production';
    const prod = await import('./lib/api.js?prod');
    await assert.rejects(prod.api.get('/attendance/me'), /API address/);
    assert.equal(calls.length, 0);
    process.env.NODE_ENV = 'development';
    const { api } = await import('./lib/api.js?dev');
    await assert.rejects(api.post('/workers/login', {}));
    assert.equal(calls[0].auth, undefined);
    assert.equal(calls[0].url, 'http://localhost:4000/api/v1/workers/login');
    await assert.rejects(api.get('/attendance?month=1'));
    assert.equal(calls.at(-1).auth, 'Bearer admin');
    const pending = api.get('/attendance/me');
    values.set('workerToken', 'new');
    await assert.rejects(pending);
    assert.equal(calls.at(-1).auth, 'Bearer old');
    assert.equal(redirects.length, 0);
    await assert.rejects(api.get('/Orders/waiting'));
    assert.equal(calls.at(-1).auth, 'Bearer new');
    assert.deepEqual(redirects, ['/worker/login?expired=1']);
    assert.deepEqual([...values.keys()], ['adminToken', 'operationalManagerToken']);
});
