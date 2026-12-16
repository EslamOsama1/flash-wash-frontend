import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const { transformSync } = require('next/dist/compiled/babel/core');
const { code } = transformSync(readFileSync(new URL('./app/worker/layout.jsx', import.meta.url), 'utf8'), {
    configFile: false, babelrc: false,
    presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
    plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
});

function header(worker, token = 'session') {
    const exports = {};
    const values = { worker, workerToken: token };
    let route;
    const imports = {
        react: { useSyncExternalStore: (_, snapshot) => snapshot() },
        'react/jsx-runtime': require('react/jsx-runtime'),
        'next/navigation': { usePathname: () => route },
        '@/components/worker/WorkerLogout': () => createElement('button', null, 'Logout'),
    };
    runInNewContext(code, {
        exports, require: id => imports[id],
        window: { localStorage: { getItem: key => values[key] } },
    });
    return (path = '/worker') => {
        route = path;
        return renderToStaticMarkup(createElement(exports.default));
    };
}

test('login to dashboard displays one personalized greeting next to logout', () => {
    const render = header(JSON.stringify({ name: '  أحمد علي  ' }));
    assert.doesNotMatch(render('/worker/login'), /<header|Logout|أحمد/);
    const html = render();
    assert.equal(html.match(/أهلاً/g)?.length, 1);
    assert.match(html, /dir="rtl".*أهلاً، <bdi>أحمد علي<\/bdi>.*Logout.*<\/header>/);
    assert.doesNotMatch(html, /Worker Dashboard/);
});

test('invalid, missing or unauthenticated worker falls back to a plain greeting', () => {
    for (const data of [null, 'invalid', '{}', '{"name":42}', '{"name":"  "}']) {
        assert.match(header(data)(), />أهلاً<\/h1>/);
    }
    assert.match(header('{"name":"Previous"}', '')(), />أهلاً<\/h1>/);
});

test('long mixed-direction names stay isolated and only the heading can shrink', () => {
    const name = 'أحمد A1 '.repeat(25).trim();
    const html = header(JSON.stringify({ name }))();
    assert.ok(html.includes('<bdi>' + name + '</bdi>'));
    assert.match(html, /min-w-0 flex-1 truncate/);
    assert.match(html, /shrink-0"><button>Logout/);
});
