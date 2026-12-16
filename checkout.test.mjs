import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { photoSlots } from './lib/wash.mjs';
import * as checkout from './lib/checkout.mjs';

const require = createRequire(import.meta.url);
const customer = { customerName: 'Test', phone: '123', car: 'Blue', plateNumber: 'ABC', helper: 'h' };
const pkg = { _id: 'p', price: 100 };
const addons = [{ _id: 'extra', price: 20 }];
const order = { ...customer, _id: 'one', status: 'pending', paymentStatus: 'pending',
  package: pkg, packagePrice: 100, addOns: addons, totalPrice: 120 };
const created = { data: { newOrder: order, cancellationToken: 'token' } };
const flush = () => new Promise(resolve => setImmediate(resolve));

// Exercise the actual JSX callbacks with in-memory hooks, storage, browser history and API.
// No Next server, DOM, external endpoints or credentials are used.
function mount(t, name = 'CustomerFlow', props = {}, mocks = {}) {
  const map = new Map();
  const storage = { get: key => map.get(key), set: (key, value) => map.set(key, value),
    remove: key => map.delete(key) };
  const api = { get: async () => ({ data: { washOrder: order, paymentSetting: {} } }),
    post: async () => { throw new Error('unexpected request'); } };
  const entries = [null];
  let position = 0;
  const events = new EventTarget();
  const move = delta => {
    if (!entries[position + delta]) return;
    position += delta;
    events.dispatchEvent(Object.assign(new Event('popstate'), { state: entries[position] }));
  };
  const history = { pushState(state) { entries.splice(++position, Infinity, state); },
    replaceState(state) { entries[position] = state; }, back: () => move(-1), forward: () => move(1) };
  globalThis.window = Object.assign(events, { history, location: { href: '/' }, confirm: () => true });
  globalThis.alert = () => {};
  const slots = [];
  let cursor;
  const hooks = {
    useState(initial) {
      const slot = slots[cursor++] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slot.value, value => { slot.value = typeof value === 'function' ? value(slot.value) : value; }];
    },
    useRef(initial) { return slots[cursor++] ??= { current: initial }; },
    useCallback(fn) { return fn; },
    useEffect(fn, deps) {
      const slot = slots[cursor++] ??= {};
      if (!slot.deps || deps.some((dep, i) => dep !== slot.deps[i])) {
        slot.cleanup?.();
        slot.deps = deps;
        slot.cleanup = fn();
      }
    },
  };
  t.after(() => {
    slots.forEach(slot => slot.cleanup?.());
    delete globalThis.window;
    delete globalThis.alert;
  });
  const { transformSync } = require('next/dist/compiled/babel/core');
  const directory = ['PhotoUpload', 'WorkerAttendance'].includes(name) ? 'worker' : 'customer';
  const { code } = transformSync(readFileSync(new URL('./components/' + directory + '/' + name + '.jsx', import.meta.url), 'utf8'), {
    configFile: false, babelrc: false,
    presets: [[require('next/dist/compiled/babel/preset-react'), { runtime: 'automatic' }]],
    plugins: [require('next/dist/compiled/babel/plugin-transform-modules-commonjs')],
  });
  const imports = { react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@/lib/checkout.mjs': checkout, '@/lib/api': { api }, '@/lib/storage': { storage }, ...mocks };
  const out = {};
  new Function('require', 'exports', code)(id => imports[id] || id, out);
  function render() {
    cursor = 0;
    const tree = out.default(props);
    return name === 'CustomerFlow' && Array.isArray(tree.props.children)
      ? tree.props.children.find(Boolean) : tree;
  }
  return { render, storage, api, history, entries };
}

async function toPayment(ctx) {
  ctx.render();
  await flush();
  ctx.render().props.onSubmit(customer);
  ctx.render().props.onSelect(pkg, addons);
  ctx.render().props.onConfirm();
  return ctx.render().props;
}

test('draft back/forward, edits, helper and selections survive without creating an order', async t => {
  const ctx = mount(t);
  const pay = await toPayment(ctx);
  assert.equal(pay.total, 120);
  pay.onBack();
  const summary = ctx.render().props;
  assert.deepEqual(summary.customerData, customer);
  summary.onBack();
  const packages = ctx.render().props;
  assert.deepEqual(packages.initialPackage, pkg);
  assert.deepEqual(packages.initialAddons, addons);
  packages.onPackageChange({ _id: 'new', price: 200 });
  packages.onAddonsChange([]);
  ctx.history.back();
  assert.deepEqual(ctx.render().props.initialData, customer);
  ctx.render().props.onDraft({ ...customer, car: 'Green' });
  ctx.history.forward();
  assert.equal(ctx.render().props.initialPackage.price, 200);
  ctx.history.forward();
  assert.equal(ctx.render().props.customerData.car, 'Green');
  ctx.history.forward();
  assert.equal(ctx.render().props.total, 200);
  assert.equal(ctx.storage.get('activeOrderId'), undefined);
  assert.deepEqual(ctx.entries.map(e => e.step), checkout.steps);
  for (const e of ctx.entries) assert.deepEqual(Object.keys(e), ['checkout', 'step']);
});

test('double submission, locked Back and payment retry use one order', async t => {
  const ctx = mount(t);
  const pay = await toPayment(ctx);
  const calls = [];
  ctx.api.post = async path => {
    calls.push(path);
    if (path === '/Orders/') return created;
    if (calls.length === 2) throw Object.assign(new Error('payment failed'), { status: 400 });
    return { data: { washOrder: { ...order, needsAttention: true } } };
  };
  const first = pay.submitPayment({});
  ctx.history.back();
  await assert.rejects(pay.submitPayment({}));
  await assert.rejects(first, /payment failed/);
  assert.equal(ctx.storage.get('activeOrderId'), 'one');
  assert.equal(ctx.render().props.onBack, null);
  ctx.history.back();
  const result = await ctx.render().props.submitPayment({});
  ctx.render().props.onComplete(result);
  assert.equal(ctx.render().type, './OrderReview');
  assert.deepEqual(calls, ['/Orders/', '/Orders/one/payment', '/Orders/one/payment']);
});

test('changed price requires explicit consent and invalidates prior payment version', async t => {
  const ctx = mount(t);
  const pay = await toPayment(ctx);
  const version = ctx.render().key;
  ctx.api.post = async () => { throw Object.assign(new Error('price'), { status: 409,
    data: { code: 'PRICE_CHANGED', totalPrice: 140, packagePrice: 115, addOns: [{ _id: 'extra', price: 25 }] } }); };
  await assert.rejects(pay.submitPayment({}), /price/);
  assert.equal(ctx.render().props.totalPrice, 140);
  ctx.history.forward();
  assert.notEqual(ctx.render().key, version);
  window.confirm = () => false;
  await assert.rejects(ctx.render().props.submitPayment({}), /السعر/);
  assert.equal(ctx.storage.get(checkout.pendingKey), undefined);
});

test('lost response uses persisted attempt without screenshot and restores cancellation token', async t => {
  const { storage } = mount(t);
  let sent;
  await assert.rejects(checkout.createOnce(storage, async (_, body) => {
    sent = body;
    throw Error('lost response');
  }, { customer: { ...customer, screenshot: 'secretFile' }, pkg, addons, file: 'secretFile' }));
  assert.ok(!JSON.stringify(storage.get(checkout.pendingKey)).includes('secretFile'));
  await checkout.createOnce(storage, async (_, body) => {
    assert.deepEqual(body, sent);
    return created;
  });
  assert.deepEqual(storage.get('activeOrderCancellation'), { orderId: 'one', token: 'token' });
  assert.equal(storage.get(checkout.pendingKey), undefined);
});

for (const [state, screen] of [[{}, './PaymentUpload'], [{ needsAttention: true }, './OrderReview'],
  ...['waiting', 'washing', 'completed', 'cancelled'].map(status => [{ status }, './OrderStatus'])]) {
  test('restore legacy ' + JSON.stringify(state) + ' to ' + screen, async t => {
    const ctx = mount(t);
    ctx.storage.set('activeOrderId', order._id);
    ctx.api.get = async () => ({ data: { washOrder: { ...order, ...state } } });
    ctx.render();
    await flush();
    assert.equal(ctx.render().type, screen);
    assert.ok(!ctx.render().props.onBack);
  });
}

function findElement(tree, predicate) {
  if (!tree || typeof tree !== 'object') return;
  if (predicate(tree)) return tree;
  const children = Array.isArray(tree) ? tree : [tree.props?.children];
  for (const child of children) {
    const found = findElement(child, predicate);
    if (found) return found;
  }
}

test('switching electronic payment method discards screenshot before submit', async t => {
  const submitPayment = t.mock.fn();
  const { render } = mount(t, 'PaymentUpload', { total: 120, submitPayment });
  render();
  await flush();
  const input = tree => findElement(tree, element => element.props?.type === 'file');
  input(render()).props.onChange({ target: { files: [new File(['test'], 'test.jpg')] } });
  assert.equal(input(render()), undefined);
  const button = findElement(render(), element => element.props?.onClick?.toString().includes("selectMethod('instapay')"));
  button.props.onClick();
  assert.ok(input(render()));
  const form = findElement(render(), element => element.type === 'form');
  await form.props.onSubmit({ preventDefault() {} });
  assert.equal(submitPayment.mock.callCount(), 0);
});

for (const action of ['start', 'finish']) {
  test(action + ' waits for both photos and sends exactly one multipart POST', async t => {
    const processing = Promise.withResolvers();
    const slots = photoSlots();
    const onSubmitting = t.mock.fn();
    const onSuccess = t.mock.fn();
    const ctx = mount(t, 'PhotoUpload', { order: { _id: 'one' }, action, onSubmitting, onSuccess }, {
      '@/lib/wash.mjs': { photoSlots: () => ({
        ...slots, capture: (index, file) => slots.capture(index, file,
          async value => index === 0 ? value : processing.promise),
      }) },
      '@/components/shared/Button': { Button: 'submit-button' },
    });
    const input = () => findElement(ctx.render(), el => el.props?.type === 'file').props;
    const button = () => findElement(ctx.render(), el => el.type === 'submit-button').props;
    const photo = new File(['photo'], 'image.jpg', { type: 'image/jpeg' });
    const select = () => input().onChange({ target: { files: [photo] } });
    ctx.api.post = t.mock.fn(async (path, form) => {
      assert.equal(path, '/Orders/one/' + action);
      assert.deepEqual([...form.keys()], ['photos', 'photos']);
      return { data: { washOrder: order } };
    });
    await select();
    const second = select();
    assert.equal(button().disabled, true);
    await button().onClick();
    assert.equal(ctx.api.post.mock.callCount(), 0);
    processing.resolve(photo);
    await second;
    assert.equal(button().disabled, false);
    await Promise.all([button().onClick(), button().onClick()]);
    assert.equal(ctx.api.post.mock.callCount(), 1);
    assert.equal(onSuccess.mock.callCount(), 1);
    assert.deepEqual(onSubmitting.mock.calls.map(call => call.arguments[0]), [true, false]);
  });
}

function attendanceDialog(t, initialAttendance = { checkIn: { time: 1000 } }) {
  const onAttendanceChange = t.mock.fn();
  const ctx = mount(t, 'WorkerAttendance', { initialAttendance, onAttendanceChange });
  ctx.api.get = t.mock.fn(async () => ({ data: { washOrder: null } }));
  const location = t.mock.fn(resolve => resolve({ coords: { latitude: 1, longitude: 2, accuracy: 10 } }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: location } });
  t.after(() => { delete navigator.geolocation; });
  const dialog = () => findElement(ctx.render(), el => el.type === 'dialog').props;
  const native = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  dialog().ref.current = native;
  const button = label => findElement(ctx.render(),
    el => el.type === 'button' && el.props.children === label)?.props;
  return { ...ctx, dialog, button, native, location, onAttendanceChange };
}

test('check-in sends no coordinates and never requests GPS', async t => {
  const ctx = attendanceDialog(t, null);
  ctx.api.get = async () => ({ data: { settings: { openingTime: '00:00', closingTime: '00:00' } } });
  ctx.api.post = t.mock.fn(async () => ({ data: { attendance: { checkIn: { time: 1000 } } } }));
  await flush();
  await ctx.button('Check In').onClick();
  assert.equal(ctx.location.mock.callCount(), 0);
  assert.deepEqual(ctx.api.post.mock.calls[0].arguments, ['/attendance/check-in', {}]);
});

test('opening and dismissing RTL checkout leaves attendance and location untouched', async t => {
  const ctx = attendanceDialog(t);
  ctx.api.post = t.mock.fn();
  ctx.button('Check Out').onClick();
  assert.equal(ctx.dialog().dir, 'rtl');
  assert.equal(ctx.native.open, true);
  ctx.button('إلغاء').onClick();
  assert.equal(ctx.native.open, false);
  ctx.button('Check Out').onClick();
  ctx.dialog().onClick({ target: ctx.native, currentTarget: ctx.native });
  assert.equal(ctx.native.open, false);
  await ctx.button('تأكيد الانصراف').onClick();
  assert.equal(ctx.location.mock.callCount(), 0);
  assert.equal(ctx.api.post.mock.callCount(), 0);
  assert.equal(ctx.onAttendanceChange.mock.callCount(), 0);
});

for (const washOrder of [{ status: 'washing' }, undefined]) {
  test('checkout blocks before requesting location: ' + JSON.stringify(washOrder), async t => {
    const ctx = attendanceDialog(t);
    ctx.api.get = async () => ({ data: { washOrder } });
    ctx.api.post = t.mock.fn();
    ctx.button('Check Out').onClick();
    await ctx.button('تأكيد الانصراف').onClick();
    assert.equal(ctx.location.mock.callCount(), 0);
    assert.equal(ctx.api.post.mock.callCount(), 0);
    assert.equal(ctx.button('Check Out').disabled, false);
    if (washOrder) {
      assert.ok(findElement(ctx.render(), el => el.props?.children === 'يجب إنهاء عمليات الغسيل الجارية أولاً'));
    }
  });
}

test('confirmation locks the dialog and sends just one checkout until success', async t => {
  const ctx = attendanceDialog(t);
  const pending = Promise.withResolvers();
  ctx.api.post = t.mock.fn(() => pending.promise);
  ctx.button('Check Out').onClick();
  const confirm = ctx.button('تأكيد الانصراف').onClick;
  const first = confirm();
  await confirm();
  await flush();
  const checks = ctx.api.get.mock.calls.filter(call => call.arguments[0] === '/Orders/my-active-wash');
  assert.equal(checks.length, 1);
  assert.equal(checks[0].arguments[1].cache, 'no-store');
  assert.equal(ctx.button('تأكيد الانصراف').disabled, true);
  const preventDefault = t.mock.fn();
  ctx.dialog().onCancel({ preventDefault });
  assert.equal(preventDefault.mock.callCount(), 1);
  assert.equal(ctx.api.post.mock.callCount(), 1);
  assert.equal(ctx.location.mock.callCount(), 0);
  assert.deepEqual(ctx.api.post.mock.calls[0].arguments, ['/attendance/check-out', {}]);
  assert.equal(ctx.onAttendanceChange.mock.callCount(), 0);
  pending.resolve({ data: { attendance: { checkIn: { time: 1000 }, checkOut: { time: 2000 } } } });
  await first;
  assert.equal(ctx.native.open, false);
  assert.equal(ctx.button('Check Out'), undefined);
  assert.deepEqual(ctx.onAttendanceChange.mock.calls.map(call => call.arguments), [[false]]);
});

test('failed checkout shows existing feedback and keeps worker checked in for retry', async t => {
  const ctx = attendanceDialog(t);
  ctx.api.post = async () => { throw new Error('Checkout rejected'); };
  ctx.button('Check Out').onClick();
  await ctx.button('تأكيد الانصراف').onClick();
  assert.equal(ctx.native.open, false);
  assert.ok(findElement(ctx.render(), el => el.props?.children === 'Checkout rejected'));
  assert.equal(ctx.button('Check Out').disabled, false);
  assert.equal(ctx.onAttendanceChange.mock.callCount(), 0);
});
