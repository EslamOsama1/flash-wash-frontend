'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, MessageCircle, Send } from 'lucide-react';
import { pollInbox } from '../lib/whatsapp.mjs';

const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');
const labels = { accepted: 'قيد الإرسال', sent: 'أُرسلت', delivered: 'تم التسليم', read: 'تمت القراءة', failed: 'فشل الإرسال' };
const time = value => new Date(value).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });

async function request(key, path, signal, data) {
    const response = await fetch(base + '/whatsapp/conversations' + path, {
        signal, cache: 'no-store', method: data ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + localStorage.getItem(key), 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error(({
        401: 'يرجى تسجيل الدخول من جديد', 403: 'ليس لديك صلاحية الوصول',
        409: 'انتهت مهلة الرد', 422: 'سبق تقديم هذا الرد. راجع المحادثة.',
        502: 'تعذر تأكيد الإرسال عبر واتساب', 503: 'إعدادات واتساب غير مكتملة',
    })[response.status] || 'تعذر إتمام الطلب');
    if (!data) return response.json();
}

// A slow tick skips the next interval. Abort stale requests on navigation.
function usePolling(load, dependencies) {
    const [error, setError] = useState('');
    useEffect(() => {
        return pollInbox(load, setError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, dependencies);
    return error;
}

function Thread({ id, tokenKey, back }) {
    const [chat, setChat] = useState(null);
    const [messages, setMessages] = useState([]);
    const [pages, setPages] = useState(1);
    const [more, setMore] = useState(false);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [failure, setFailure] = useState('');
    const [refresh, setRefresh] = useState(0);
    const [closedAt, setClosedAt] = useState(null);
    const expired = !chat?.lastIncoming || closedAt === chat.lastIncoming;
    const scroll = useRef(null);
    const anchor = useRef(null);
    const lock = useRef(false);
    const retry = useRef(null);
    const url = '/' + id;
    const error = usePolling(async signal => {
        const result = await request(tokenKey, url + '/messages?pages=' + pages, signal);
        if (signal.aborted) return;
        const box = scroll.current;
        const first = [...box.children].find(el => el.offsetTop + el.offsetHeight > box.scrollTop);
        anchor.current = box.scrollHeight - box.scrollTop - box.clientHeight > 48 && first
            ? [first.id, first.offsetTop - box.scrollTop] : null;
        if (Date.now() >= Date.parse(result.chat.lastIncoming) + 86400000) {
            setClosedAt(result.chat.lastIncoming);
        }
        setChat(result.chat);
        setMessages(result.messages);
        setMore(result.messages.length === pages * 50 && pages < 20);
        if (result.chat.unread && document.visibilityState === 'visible') {
            const { unread, lastIncoming } = result.chat;
            await request(tokenKey, url + '/read', signal, { unread, lastIncoming });
        }
    }, [id, tokenKey, pages, refresh]);

    useLayoutEffect(() => {
        const box = scroll.current;
        const el = anchor.current && document.getElementById(anchor.current[0]);
        box.scrollTop = el ? el.offsetTop - anchor.current[1] : box.scrollHeight;
    }, [messages]);

    useEffect(() => {
        const remaining = new Date(chat?.lastIncoming || 0).getTime() + 86400000 - Date.now();
        const timer = setTimeout(() => setClosedAt(chat?.lastIncoming), Math.max(0, remaining));
        return () => clearTimeout(timer);
    }, [chat?.lastIncoming]);

    async function send(event) {
        event.preventDefault();
        if (lock.current || expired || !draft.trim()) return;
        lock.current = true;
        setSending(true);
        setFailure('');
        retry.current ||= crypto.randomUUID();
        try {
            await request(tokenKey, url + '/messages', AbortSignal.timeout(25000),
                { text: draft, clientId: retry.current });
            setDraft('');
            retry.current = null;
            if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
        } catch (e) {
            setFailure(e.message || 'تعذر الإرسال');
        } finally {
            setSending(false);
            lock.current = false;
            setRefresh(n => n + 1);
        }
    }

    return <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-100 p-4">
            <button aria-label="رجوع" onClick={back} className="md:hidden"><ArrowRight /></button>
            <div><strong>{chat?.name || 'محادثة واتساب'}</strong>
                <div dir="ltr" className="text-xs text-slate-500">{chat?.phone}</div></div>
        </header>
        {error && <p role="alert" className="p-3 text-red-700">{error}</p>}
        <div ref={scroll} className="relative flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4 [overflow-anchor:none]">
            {!chat && !error && 'جارٍ التحميل…'}
            {more && <button id="older" className="block w-full text-sm text-blue-700" onClick={() => setPages(n => n + 1)}>عرض رسائل أقدم</button>}
            {messages.map(m => <article key={m._id} id={m._id}
                className={`w-fit max-w-[85%] rounded-2xl px-4 py-2 shadow-sm ${m.direction === 'out' ? 'ms-auto rounded-bl-sm bg-blue-600 text-white' : 'rounded-br-sm bg-white'}`}>
                {m.type === 'template' && <small>إشعار إتمام الغسيل</small>}
                <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">{m.text}</p>
                <div className="mt-1 text-xs opacity-85">{time(m.at)} {labels[m.status]}</div>
            </article>)}
        </div>
        {failure && <p role="alert" className="p-2 text-red-700">{failure}</p>}
        {chat && expired && <p className="bg-amber-50 p-3 text-sm text-amber-900">الرد متاح فقط خلال ٢٤ ساعة من آخر رسالة للعميل. انتظر رسالة جديدة.</p>}
        <form onSubmit={send} className="flex gap-2 p-3">
            <input className="min-w-0 flex-1 rounded-xl bg-slate-100 px-3" placeholder="اكتب ردك…" maxLength={4096}
                disabled={expired || sending} value={draft} onChange={e => { setDraft(e.target.value); retry.current = null; }} />
            <button aria-label="إرسال" disabled={expired || sending || !draft.trim()} className="rounded-xl bg-blue-600 p-3 text-white disabled:opacity-40"><Send size={19} /></button>
        </form>
    </section>;
}

export default function Inbox({ tokenKey }) {
    const [id, select] = useState('');
    const [query, search] = useState('');
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState(null);
    const error = usePolling(async signal => {
        const data = await request(tokenKey, '?page=' + page + '&q=' + encodeURIComponent(query), signal);
        if (!signal.aborted) setRows(data);
    }, [tokenKey, page, query, id]);
    return <div dir="rtl" lang="ar" className={`p-2 text-slate-900 lg:p-5 ${tokenKey === 'adminToken' ? 'h-[calc(100dvh-4rem)] lg:h-dvh' : 'mt-16 h-[calc(100dvh-4rem)] md:mt-0 md:h-dvh'}`}>
        <div className="flex h-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <aside className={`${id ? 'hidden' : 'flex'} w-full flex-col border-e border-slate-200 md:flex md:w-72 lg:w-80`}>
                <h1 className="flex items-center gap-2 p-4 text-xl font-bold"><MessageCircle className="text-emerald-600" />واتساب</h1>
                <input placeholder="بحث بالاسم أو رقم الهاتف" value={query} className="mx-3 mb-3 rounded-xl bg-slate-100 p-3 text-sm"
                    onChange={e => { search(e.target.value); setPage(1); setRows(null); }} />
                <div className="flex-1 overflow-auto">
                    {error && <p role="alert" className="p-4 text-red-700">{error}</p>}
                    {!error && !rows?.length && <p className="p-4 text-slate-500">{rows ? 'لا توجد محادثات' : 'جارٍ التحميل…'}</p>}
                    {rows?.map(row => <button key={row._id} onClick={() => select(row._id)}
                        className={`block w-full border-t border-slate-100 p-4 text-start hover:bg-slate-50 ${id === row._id ? 'bg-blue-50' : ''}`}>
                        {row.unread > 0 && <span className="float-left rounded-full bg-emerald-600 px-2 text-sm text-white">{row.unread}</span>}
                        <strong className="block truncate">{row.name || row.phone}</strong>
                        <p className="truncate text-sm text-slate-600">{row.lastMessage}</p>
                        <small className="text-slate-500">{time(row.lastAt)}</small>
                    </button>)}
                </div>
                <footer className="flex justify-between p-3 text-sm text-blue-700">
                    <button disabled={page === 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">السابق</button>
                    {page}
                    <button disabled={rows?.length !== 30} onClick={() => setPage(page + 1)} className="disabled:opacity-40">التالي</button>
                </footer>
            </aside>
            {id ? <Thread key={id} id={id} tokenKey={tokenKey} back={() => select('')} /> :
                <p className="m-auto hidden text-slate-500 md:block">اختر محادثة لعرض الرسائل</p>}
        </div>
    </div>;
}
