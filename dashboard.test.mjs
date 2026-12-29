import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { createDashboard } from './lib/adminDashboard.mjs';

const response = (needsAttention, ids = []) => ({
    data: { stats: { needsAttention }, needsAttentionOrders: ids.map(_id => ({ _id })) },
});

test('single polling loop coalesces refreshes, uses count-only elsewhere and stops when hidden', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let state;
    const pending = Promise.withResolvers();
    const get = t.mock.fn(() => pending.promise);
    const store = createDashboard(get, next => { state = next; });
    const initial = store.start(false);
    assert.equal(store.refresh(), initial);
    await Promise.resolve();
    t.mock.timers.tick(30000);
    assert.equal(get.mock.callCount(), 1);
    assert.equal(get.mock.calls[0].arguments[0], '/operations/dashboard?attentionOnly=1');
    pending.resolve({ data: { stats: { needsAttention: 43 } } });
    await initial;
    assert.equal(state.data.stats.needsAttention, 43);
    t.mock.timers.tick(10000);
    await store.refresh();
    assert.equal(get.mock.callCount(), 2);
    store.stop();
    t.mock.timers.tick(30000);
    assert.equal(get.mock.callCount(), 2);
});

test('resolution immediately updates list and global total, ignores stale GET, preserves count on error', async t => {
    let state;
    const stale = Promise.withResolvers();
    const replies = [response(42, ['a', 'b']), stale.promise, response(41, ['b']), null, response(0)];
    const get = t.mock.fn(async () => {
        const value = replies.shift();
        if (!value) throw new Error('offline');
        return value;
    });
    const store = createDashboard(get, next => { state = next; });
    t.after(() => store.stop());
    await store.start(true);
    assert.equal(get.mock.calls[0].arguments[0], '/operations/dashboard');
    const refresh = store.refresh();
    await Promise.resolve();
    store.resolveOrder('a');
    assert.equal(state.data.stats.needsAttention, 41);
    assert.deepEqual(state.data.needsAttentionOrders, [{ _id: 'b' }]);
    assert.equal(get.mock.callCount(), 2);
    stale.resolve(response(42, ['a', 'b']));
    await refresh;
    assert.equal(get.mock.callCount(), 3);
    assert.equal(state.data.stats.needsAttention, 41);
    await store.refresh();
    assert.equal(state.error, 'offline');
    assert.equal(state.data.stats.needsAttention, 41);
    await store.invalidate();
    assert.equal(state.data.stats.needsAttention, 0);
});

test('desktop and mobile render the full count on the active page and hide zero', () => {
    const require = createRequire(import.meta.url);
    const { transformSync } = require('next/dist/compiled/babel/core');
    const { code } = transformSync(readFileSync(new URL('./components/admin/AdminSidebar.jsx', import.meta.url), 'utf8'), {
        configFile: false, babelrc: false,
        presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
        plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
    });
    let count = 123;
    const mocks = {
        'next/link': 'a', 'next/navigation': { usePathname: () => '/admin/needs-attention' },
        './AdminDashboardProvider': { useAdminDashboard: () => ({ count }) },
        '@/components/BranchSelector': () => null, './LogoutButton': () => null, '@/lib/api': {},
    };
    const out = {};
    new Function('require', 'exports', code)(id => mocks[id] ?? require(id), out);
    const render = () => renderToStaticMarkup(createElement(out.default));
    const html = render();
    assert.equal(html.match(/123 unresolved orders/g)?.length, 2);
    assert.equal(html.match(/motion-safe:animate-pulse/g)?.length, 2);
    count = 0;
    assert.doesNotMatch(render(), /unresolved orders/);
});
