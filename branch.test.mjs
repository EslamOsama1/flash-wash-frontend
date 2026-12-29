import * as booking from './lib/booking.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { transformSync } = require('next/dist/compiled/babel/core');
const { code } = transformSync(readFileSync(new URL('./lib/api.js', import.meta.url), 'utf8'), {
    configFile: false, babelrc: false,
    plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
});

async function headers(pathname, endpoint) {
    const out = {};
    let sent;
    runInNewContext(code, {
        exports: out, require: id => id.includes('booking') ? booking : {},
        process: { env: { NEXT_PUBLIC_API_URL: 'https://test.invalid' } },
        window: { location: { pathname }, sessionStorage: { getItem: key => key } },
        localStorage: { getItem: key => key },
        fetch: async (_, options) => {
            sent = options.headers;
            return { ok: true, json: async () => ({}) };
        },
    });
    await out.api.get(endpoint);
    return sent;
}

test('branch headers follow the staff role and never leak into worker or public flows', async () => {
    const bookingHeaders = await headers('/b/east', '/packages');
    assert.equal(bookingHeaders['X-Booking-Branch'], 'east');
    assert.equal(bookingHeaders['X-Branch-Id'], undefined);
    const admin = await headers('/admin/packages', '/packages/admin');
    assert.equal(admin.Authorization, 'Bearer adminToken');
    assert.equal(admin['X-Branch-Id'], 'adminBranch');
    const ops = await headers('/operations/orders', '/Orders/history');
    assert.equal(ops.Authorization, 'Bearer operationalManagerToken');
    assert.equal(ops['X-Branch-Id'], 'operationsBranch');
    const worker = await headers('/worker', '/business-settings');
    assert.equal(worker.Authorization, 'Bearer workerToken');
    assert.equal(worker['X-Branch-Id'], undefined);
    assert.equal((await headers('/', '/packages'))['X-Branch-Id'], undefined);
    assert.equal((await headers('/admin', '/branches'))['X-Branch-Id'], undefined);
});
