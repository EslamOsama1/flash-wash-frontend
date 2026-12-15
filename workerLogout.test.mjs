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
    const exports = {};
    const modules = {
        react: { useRef: current => ({ current }) },
        'react/jsx-runtime': require('react/jsx-runtime'),
        'next/navigation': { useRouter: () => ({ push: url => actions.push(['push', url]) }) },
    };
    runInNewContext(code, {
        exports, require: id => modules[id],
        localStorage: { removeItem: key => actions.push(['remove', key]) },
        document: { set cookie(value) { actions.push(['cookie', value]); } },
    });
    const [trigger, dialog] = exports.default().props.children;
    const native = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
    dialog.props.ref.current = native;
    const [title, message, buttons] = dialog.props.children.props.children;
    const [cancel, confirm] = buttons.props.children;
    return { actions, trigger, dialog, title, message, cancel, confirm, native };
}

test('worker logout opens an RTL confirmation and cancellation leaves session and route intact', () => {
    const { actions, trigger, dialog, title, message, cancel, confirm, native } = mount();
    trigger.props.onClick();
    assert.equal(native.open, true);
    assert.equal(dialog.props.dir, 'rtl');
    assert.equal(title.props.children, 'تسجيل الخروج');
    assert.equal(message.props.children, 'هل أنت متأكد من تسجيل الخروج؟');
    assert.equal(confirm.props.children, 'تسجيل الخروج');
    assert.match(confirm.props.className, /bg-red-/);
    assert.equal(cancel.props.children, 'إلغاء');
    cancel.props.onClick();
    assert.equal(native.open, false);
    trigger.props.onClick();
    dialog.props.onClick({ target: native, currentTarget: native });
    assert.equal(native.open, false);
    confirm.props.onClick();
    assert.deepEqual(actions, []);
});

test('explicit confirmation clears only worker credentials and redirects once', () => {
    const { actions, trigger, confirm, native } = mount();
    trigger.props.onClick();
    assert.deepEqual(actions, []);
    confirm.props.onClick();
    confirm.props.onClick();
    assert.equal(native.open, false);
    assert.deepEqual(actions, [
        ['remove', 'workerToken'],
        ['remove', 'worker'],
        ['cookie', 'workerToken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'],
        ['push', '/worker/login'],
    ]);
});
