export const steps = ['INFO', 'PACKAGES', 'SUMMARY', 'PAYMENT'];

export function orderStep(order) {
  if (['cancelled', 'completed', 'waiting', 'washing'].includes(order.status)) return 'STATUS';
  if (order.status !== 'pending') return null;
  if (order.needsAttention) return 'REVIEW';
  if (order.paymentStatus === 'pending') return 'PAYMENT';
  if (order.paymentStatus === 'paid') return 'STATUS';
  return null;
}

export function allowedStep(step, customer, pkg) {
  if (!steps.includes(step) || !customer?.customerName || !customer.phone ||
      !customer.car || !customer.plateNumber) return 'INFO';
  return !pkg?._id && steps.indexOf(step) > 1 ? 'PACKAGES' : step;
}

export const totalFor = (pkg, addons) => Number(pkg?.price || 0) +
  addons.reduce((sum, addon) => sum + Number(addon.price), 0);

export function applyPrices(pkg, addons, quote) {
  const prices = new Map(quote.addOns.map(item => [item._id, item.price]));
  return [{ ...pkg, price: quote.packagePrice },
    addons.map(item => ({ ...item, price: prices.get(item._id) }))];
}

export const paymentVersion = (pkg, addons, total) =>
  JSON.stringify([pkg?._id, addons.map(item => item._id).sort(), total]);

const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),
  byte => byte.toString(16).padStart(2, '0')).join('');

export const pendingKey = 'pendingCheckout';

// Only order fields and retry credentials cross reloads. Payment evidence stays in memory.
export async function createOnce(storage, post, draft) {
  if (storage.get('activeOrderId')) throw new Error('يوجد طلب حالي، يرجى إعادة تحميل الصفحة');
  let attempt = storage.get(pendingKey);
  if (!attempt) {
    if (!draft) throw new Error('Missing checkout');
    const { customerName, phone, car, plateNumber, helper } = draft.customer;
    attempt = {
      customerName, phone, car, plateNumber, helper: helper || null,
      package: draft.pkg._id, addOns: draft.addons.map(item => item._id),
      expectedTotal: totalFor(draft.pkg, draft.addons),
      checkoutKey: nonce(), checkoutSecret: nonce(),
    };
    storage.set(pendingKey, attempt);
    if (storage.get(pendingKey)?.checkoutSecret !== attempt.checkoutSecret) {
      throw new Error('تعذر حفظ الطلب بأمان. يرجى السماح بالتخزين وإعادة المحاولة');
    }
  } else if (draft) {
    throw new Error('يرجى استعادة الطلب الحالي');
  }
  let response;
  try {
    response = await post('/Orders/', attempt);
  } catch (error) {
    if ([400, 404].includes(error.status) || ['PRICE_CHANGED', 'ACTIVE_ORDER', 'BRANCH_CLOSED'].includes(error.data?.code)) {
      storage.remove(pendingKey);
    }
    throw error;
  }
  const { newOrder, cancellationToken } = response?.data || {};
  if (!newOrder?._id || !cancellationToken) throw new Error('Invalid order response');
  storage.set('activeOrderCancellation', { orderId: newOrder._id, token: cancellationToken });
  if (storage.get('activeOrderCancellation')?.token !== cancellationToken) throw new Error('Storage unavailable');
  storage.set('activeOrderId', newOrder._id);
  if (storage.get('activeOrderId') !== newOrder._id) throw new Error('Storage unavailable');
  storage.remove(pendingKey);
  return newOrder;
}

export function checkoutLock(task) {
  return navigator.locks ? navigator.locks.request('flash-wash-checkout:' + (globalThis.location?.pathname || '/'), task) : task();
}
