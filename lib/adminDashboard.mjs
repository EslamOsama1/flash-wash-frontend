export const attentionChannel = 'flash-wash-attention';

export function notifyOrderChange() {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(attentionChannel);
    channel.postMessage('refresh');
    channel.close();
}

// One request at a time for the whole admin layout, including both sidebar layouts.
export function createDashboard(get, publish) {
    let data = null;
    let full = false;
    let running = false;
    let revision = 0;
    let request;
    let timer;
    let error = '';

    const emit = () => publish({ data, error, refreshing: Boolean(request) });

    function refresh() {
        if (!running || request) return request;
        clearTimeout(timer);
        const current = revision;
        const details = full;
        request = Promise.resolve().then(async () => {
            if (!running || current !== revision) return;
            const url = '/operations/dashboard' + (details ? '' : '?attentionOnly=1');
            const response = await get(url);
            if (!running || current !== revision) return;
            const next = response?.data;
            if (!Number.isInteger(next?.stats?.needsAttention) ||
                (details && !Array.isArray(next.needsAttentionOrders))) {
                throw new Error('Dashboard stats not found');
            }
            data = next;
            error = '';
        }).catch(err => {
            if (current === revision) error = err.message || 'Failed to load dashboard data.';
        }).finally(() => {
            request = null;
            if (!running) return;
            // A mutation or route change invalidated the in-flight result.
            if (current !== revision) return refresh();
            emit();
            timer = setTimeout(refresh, 10000);
        });
        emit();
        return request;
    }

    function invalidate() {
        revision++;
        return refresh();
    }

    function resolveOrder(id) {
        const orders = data?.needsAttentionOrders;
        if (orders?.some(order => (order._id || order.id) === id)) {
            data = {
                ...data,
                needsAttentionOrders: orders.filter(order => (order._id || order.id) !== id),
                stats: { ...data.stats, needsAttention: Math.max(0, data.stats.needsAttention - 1) },
            };
            emit();
        }
        return invalidate();
    }

    return {
        refresh, invalidate, resolveOrder,
        start(details) {
            full = details;
            running = true;
            return refresh();
        },
        stop() {
            running = false;
            revision++;
            clearTimeout(timer);
        },
    };
}
