import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { transformSync } = require('next/dist/compiled/babel/core');
const { code } = transformSync(readFileSync(new URL('./components/worker/WorkerLogout.jsx', import.meta.url), 'utf8'), {
    configFile: false, babelrc: false,
    presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
    plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
});

function mount() {
    const actions = [];
    const calls = [];
    const state = { attendance: null, washOrder: null, token: 'worker', error: '' };
    const exports = {};
    const storage = { removeItem: key => actions.push(['remove', key]) };
    const doc = { set cookie(value) { actions.push(['cookie', value]); } };
    const session = {};
    runInNewContext(transformSync(readFileSync(new URL('./lib/workerSession.mjs', import.meta.url), 'utf8'), {
        configFile: false, babelrc: false,
        plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
    }).code, { exports: session, localStorage: storage, document: doc });
    const modules = {
        '@/lib/workerSession.mjs': session,
        '@/lib/api': { api: { async get(path, options) {
            calls.push(path);
            assert.equal(options.cache, 'no-store');
            await state.delay;
            if (state.fail === path) throw new Error('offline');
            return { data: path === '/attendance/me'
                ? { attendance: state.attendance } : { washOrder: state.washOrder } };
        } } },
        react: {
            useRef: current => ({ current }),
            useEffect: () => {},
            useState: initial => [initial, value => {
                if (typeof initial === 'string') state.error = value;
            }],
        },
        'react/jsx-runtime': require('react/jsx-runtime'),
        'next/navigation': { useRouter: () => ({ replace: url => actions.push(['replace', url]) }) },
    };
    runInNewContext(code, {
        exports, require: id => modules[id],
        AbortController, setTimeout, clearTimeout,
        localStorage: { getItem: () => state.token },
        document: { set cookie(value) { actions.push(['cookie', value]); } },
    });
    const [trigger, , dialog] = exports.default().props.children;
    const native = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
    dialog.props.ref.current = native;
    const [title, message, buttons] = dialog.props.children.props.children;
    const [cancel, confirm] = buttons.props.children;
    return { state, calls, actions, trigger, dialog, title, message, cancel, confirm, native };
}

test('worker logout opens an RTL confirmation and cancellation leaves session and route intact', async () => {
    const { actions, trigger, dialog, title, message, cancel, confirm, native } = mount();
    await trigger.props.onClick();
    assert.equal(native.open, true);
    assert.equal(dialog.props.dir, 'rtl');
    assert.equal(title.props.children, 'تسجيل الخروج');
    assert.equal(message.props.children, 'هل أنت متأكد من تسجيل الخروج؟');
    assert.equal(confirm.props.children, 'تسجيل الخروج');
    assert.match(confirm.props.className, /bg-red-/);
    assert.equal(cancel.props.children, 'إلغاء');
    cancel.props.onClick();
    assert.equal(native.open, false);
    await trigger.props.onClick();
    dialog.props.onClick({ target: native, currentTarget: native });
    assert.equal(native.open, false);
    await confirm.props.onClick();
    assert.deepEqual(actions, []);
});

test('both steps read fresh data once and only clear worker credentials after confirmation', async () => {
    const { actions, calls, state, trigger, confirm, native } = mount();
    state.attendance = { checkIn: { time: '09:00' }, checkOut: { time: '17:00' } };
    await Promise.all([trigger.props.onClick(), trigger.props.onClick()]);
    assert.deepEqual(actions, []);
    assert.equal(native.open, true);
    await Promise.all([confirm.props.onClick(), confirm.props.onClick()]);
    assert.deepEqual(calls, ['/attendance/me', '/Orders/my-active-wash', '/attendance/me', '/Orders/my-active-wash']);
    assert.equal(native.open, false);
    assert.deepEqual(actions, [
        ['cookie', 'workerToken=; Path=/; Max-Age=0; SameSite=Lax'],
        ['remove', 'workerToken'],
        ['remove', 'worker'],
        ['replace', '/worker/login'],
    ]);
});

for (const confirming of [false, true]) {
    test('active wash takes priority after checkout or failed attendance lookup, confirming=' + confirming, async () => {
        for (const fail of [null, '/attendance/me']) {
            const { state, trigger, confirm, actions, native } = mount();
            state.attendance = { checkIn: { time: '09:00' }, checkOut: { time: '17:00' } };
            if (confirming) await trigger.props.onClick();
            state.fail = fail;
            state.washOrder = { status: 'washing' };
            await (confirming ? confirm : trigger).props.onClick();
            assert.equal(state.error, 'يجب إنهاء عمليات الغسيل الجارية أولاً');
            assert.equal(native.open, false);
            assert.deepEqual(actions, []);
        }
    });

    test('blocks open attendance and prioritizes active washes, confirming=' + confirming, async () => {
        for (const washing of [true, false]) {
            const { state, trigger, confirm, actions, native } = mount();
            if (confirming) await trigger.props.onClick();
            state.attendance = { checkIn: { time: '09:00' } };
            if (washing) state.washOrder = { status: 'washing' };
            await (confirming ? confirm : trigger).props.onClick();
            assert.equal(state.error, washing
                ? 'يجب إنهاء عمليات الغسيل الجارية أولاً' : 'يجب تسجيل الانصراف أولاً');
            assert.equal(native.open, false);
            assert.deepEqual(actions, []);
        }
    });

    test('failed verification is retryable, confirming=' + confirming, async () => {
        for (const endpoint of ['/attendance/me', '/Orders/my-active-wash']) {
            const { state, trigger, confirm, actions, native } = mount();
            if (confirming) await trigger.props.onClick();
            state.fail = endpoint;
            await (confirming ? confirm : trigger).props.onClick();
            assert.ok(state.error);
            assert.equal(native.open, false);
            assert.deepEqual(actions, []);
            state.fail = null;
            await trigger.props.onClick();
            assert.equal(native.open, true);
        }
    });
}

test('unknown data, changed worker or cancellation during revalidation cannot log out', async () => {
    for (const change of [{ attendance: undefined }, { washOrder: undefined }, { token: 'other' }, { cancel: true }]) {
        const { state, trigger, confirm, cancel, actions, native } = mount();
        await trigger.props.onClick();
        Object.assign(state, change);
        const pending = confirm.props.onClick();
        if (change.cancel) cancel.props.onClick();
        await pending;
        assert.equal(native.open, false);
        assert.deepEqual(actions, []);
    }
});
