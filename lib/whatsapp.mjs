export function pollInbox(load, setError) {
    const controller = new AbortController();
    let busy = false;
    async function tick() {
        if (busy || controller.signal.aborted) return;
        busy = true;
        try {
            await load(controller.signal);
            if (!controller.signal.aborted) setError('');
        } catch (e) {
            if (!controller.signal.aborted) setError(e.message || 'تعذر الاتصال');
        } finally { busy = false; }
    }
    const timer = setInterval(tick, 5000);
    tick();
    return () => { clearInterval(timer); controller.abort(); };
}
