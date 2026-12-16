import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { transformSync } = require('next/dist/compiled/babel/core');
const { code } = transformSync(readFileSync(new URL('./app/worker/page.jsx', import.meta.url), 'utf8'), {
    configFile: false, babelrc: false,
    presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
    plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
});

test('checked-out dashboard shows each remaining assignment without enabling waiting orders', async () => {
    const exports = {};
    const state = [];
    const effects = [];
    let index;
    const orders = ['first', 'second'].map(_id => ({ _id, status: 'washing' }));
    const calls = [];
    const modules = {
        react: {
            useCallback: fn => fn,
            useEffect: fn => effects.push(fn),
            useState(initial) {
                const i = index++;
                if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
                return [state[i], value => { state[i] = value; }];
            },
        },
        'react/jsx-runtime': require('react/jsx-runtime'),
        '@/lib/wash.mjs': { waitingPoller: () => () => assert.fail('Waiting list must stay disabled') },
        '@/components/worker/ActiveWash': 'active-wash',
        '@/components/worker/WorkerAttendance': 'attendance',
        '@/components/worker/WaitingCars': 'waiting',
        '@/components/shared/Loader': { Loader: 'loader' },
        '@/lib/api': { api: { async get(path) {
            calls.push(path);
            if (path === '/attendance/me') {
                return { data: { attendance: { checkIn: { time: '09:00' }, checkOut: { time: '17:00' } } } };
            }
            return { data: { washOrder: orders.shift() ?? null } };
        } } },
    };
    runInNewContext(code, { exports, require: id => modules[id], queueMicrotask });
    function render() {
        index = 0;
        effects.length = 0;
        const page = exports.default();
        effects[1]();
        return page.props.children?.[1];
    }
    render();
    effects[0]();
    await new Promise(resolve => setImmediate(resolve));
    for (const id of ['first', 'second']) {
        const active = render();
        assert.equal(active.type, 'active-wash');
        assert.equal(active.props.order._id, id);
        await active.props.onFinish();
    }
    assert.equal(render(), false);
    assert.deepEqual(calls, ['/attendance/me', ...Array(3).fill('/Orders/my-active-wash')]);
});
