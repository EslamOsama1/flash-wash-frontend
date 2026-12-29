'use client';

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    ArrowRight, Check, CheckCheck, ChevronLeft, ChevronRight, CircleAlert, Clock3,
    MessageCircle, MessagesSquare, Search, Send, UserRound,
} from 'lucide-react';
import { api } from '@/lib/api';
import { pollInbox } from '../lib/whatsapp.mjs';

const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');
const labels = { accepted: 'قيد الإرسال', sent: 'أُرسلت', delivered: 'تم التسليم', read: 'تمت القراءة', failed: 'فشل الإرسال' };
const cairo = options => new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', ...options });
const clock = cairo({ hour: 'numeric', minute: '2-digit' });
const calendar = cairo({ day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = cairo({ day: 'numeric', month: 'short' });
const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' });

// Compare local calendar days, including the days Cairo changes clocks.
function dateLabel(value, compact = false) {
    const date = new Date(value);
    const today = Date.parse(dayKey.format(new Date()));
    const day = Date.parse(dayKey.format(date));
    if (today === day) return compact ? clock.format(date) : 'اليوم';
    if (today - day === 86400000) return 'أمس';
    return (compact ? shortDate : calendar).format(date);
}

function Avatar({ contact }) {
    const initials = contact?.name?.trim().split(/\s+/).slice(0, 2)
        .map(word => Array.from(word)[0]).join('').toUpperCase();
    const colors = ['bg-blue-100 text-blue-800', 'bg-teal-100 text-teal-800',
        'bg-indigo-100 text-indigo-800', 'bg-sky-100 text-sky-800'];
    const tone = Number(contact?.phone?.slice(-2)) % colors.length;
    return <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-full font-bold ${colors[tone] || colors[0]}`}>
        {initials || <UserRound size={21} />}
    </span>;
}

function Notice({ children }) {
    return <p role="alert" className="flex items-center gap-2 bg-rose-50 px-4 py-3 text-sm text-rose-800">
        <CircleAlert size={17} className="shrink-0" />{children}
    </p>;
}

function Loading() {
    return <div role="status" className="mx-auto flex w-fit items-center gap-2 py-8 text-sm text-slate-600">
        <Clock3 size={16} /> جارٍ التحميل…
    </div>;
}

function Delivery({ status }) {
    if (!labels[status]) return null;
    if (status === 'failed') return <span className="flex items-center gap-1 font-bold text-rose-700">
        <CircleAlert size={14} />{labels.failed}
    </span>;
    const Icon = status === 'accepted' ? Clock3 : status === 'sent' ? Check : CheckCheck;
    return <span role="img" aria-label={labels[status]} title={labels[status]}>
        <Icon size={16} strokeWidth={2.3} className={status === 'read' ? 'text-blue-600' : 'text-slate-500'} />
    </span>;
}

function Bubble({ message: m }) {
    const outgoing = m.direction === 'out';
    return <article id={m._id} className={`w-fit max-w-[88%] rounded-2xl px-3.5 py-2 shadow-sm ring-1 ring-black/5 sm:max-w-[80%] xl:max-w-[70%] ${outgoing
        ? 'ms-auto rounded-bl-sm bg-[#dcf8e8]' : 'rounded-br-sm bg-white'}`}>
        {m.type === 'template' && <small className="mb-1 block border-b border-emerald-900/10 pb-1 font-bold text-teal-800">إشعار إتمام الغسيل</small>}
        <p dir="auto" className="text-[15px] leading-7 whitespace-pre-wrap wrap-anywhere">{m.text}</p>
        <footer className="mt-0.5 flex items-center justify-end gap-1.5 text-xs text-slate-600">
            <time dateTime={m.at}>{clock.format(new Date(m.at))}</time>
            <Delivery status={m.status} />
        </footer>
    </article>;
}

async function request(key, inbox, path, signal, data) {
    const response = await fetch(base + '/whatsapp/conversations' + path, {
        signal, cache: 'no-store', method: data ? 'POST' : 'GET',
        headers: { ...(inbox === 'unassigned' ? { 'X-Inbox': inbox } : { 'X-Branch-Id': inbox }),
            Authorization: 'Bearer ' + localStorage.getItem(key), 'Content-Type': 'application/json' },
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

function Thread({ id, tokenKey, back, inbox, branches, choose }) {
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
        const result = await request(tokenKey, inbox, url + '/messages?pages=' + pages, signal);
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
            await request(tokenKey, inbox, url + '/read', signal, { unread, lastIncoming });
        }
    }, [id, tokenKey, inbox, pages, refresh]);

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
            await request(tokenKey, inbox, url + '/messages', AbortSignal.timeout(25000),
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
        <header className="flex min-h-18 items-center gap-3 border-b border-slate-200 px-3 md:px-5">
            <button aria-label="رجوع" onClick={back} className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700 md:hidden"><ArrowRight size={21} /></button>
            <Avatar contact={chat} />
            <div className="min-w-0">
                <h2 className="truncate font-bold"><bdi>{chat?.name || 'محادثة واتساب'}</bdi></h2>
                <div dir="ltr" className="text-right text-sm text-slate-500">{chat?.phone}</div>
            </div>
        </header>
        {error && <Notice>{error}</Notice>}
        <div ref={scroll} className="relative min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-[#f0f4f6] px-3 py-4 [overflow-anchor:none] sm:px-5 xl:px-9">
            {!chat && !error && <Loading />}
            {chat && !messages.length && !error && <p className="py-8 text-center text-sm text-slate-500">لا توجد رسائل بعد</p>}
            {more && <button id="older" className="mx-auto block rounded-full bg-white px-4 py-2 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-50" onClick={() => setPages(n => n + 1)}>عرض رسائل أقدم</button>}
            {messages.map((m, index) => {
                const day = dayKey.format(new Date(m.at));
                const newDay = !index || day !== dayKey.format(new Date(messages[index - 1].at));
                return <Fragment key={m._id}>
                    {newDay && <div id={`day-${day}`} className="flex justify-center py-2">
                        <time dateTime={day} className="rounded-full bg-white/90 px-4 py-1.5 text-xs font-semibold text-slate-600 shadow-sm">
                            {dateLabel(m.at)}
                        </time>
                    </div>}
                    <Bubble message={m} />
                </Fragment>;
            })}
        </div>
        {failure && <Notice>{failure}</Notice>}
        {inbox === 'unassigned' ? <form className="flex gap-3 border-t border-slate-200 p-4" onSubmit={async event => {
            event.preventDefault();
            const branchId = new FormData(event.currentTarget).get('branchId');
            if (!confirm('تعيين جميع رسائل هذه المحادثة غير المعينة للفرع المحدد؟')) return;
            setSending(true);
            try {
                await request(tokenKey, inbox, url + '/assign', AbortSignal.timeout(15000), { branchId });
                choose(branchId);
            } catch {
                setFailure('تعذر تعيين المحادثة. يرجى تحديث الصفحة.');
                setSending(false);
            }
        }}>
            <select aria-label="الفرع" required name="branchId" defaultValue="" className="min-w-0 flex-1 rounded-lg border p-2">
                <option value="" disabled>اختر الفرع</option>
                {branches.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
            <button disabled={!chat || sending} className="rounded-lg bg-blue-600 px-4 text-white">تعيين المحادثة</button>
        </form> : <>
        {chat && expired && <p className="flex items-center gap-2 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
            <Clock3 size={17} className="shrink-0" />الرد متاح فقط خلال ٢٤ ساعة من آخر رسالة للعميل. انتظر رسالة جديدة.
        </p>}
        <form onSubmit={send} className="flex items-center gap-2.5 border-t border-slate-200 p-3 sm:px-5">
            <input aria-label="نص الرد" className="h-12 min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-5 outline-none placeholder:text-slate-500 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 disabled:opacity-60" placeholder="اكتب ردك…" maxLength={4096}
                disabled={expired || sending} value={draft} onChange={e => { setDraft(e.target.value); retry.current = null; }} />
            <button aria-label="إرسال" disabled={expired || sending || !draft.trim()} className="grid size-12 shrink-0 place-items-center rounded-full bg-blue-600 text-white enabled:hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500">
                {sending ? <Clock3 size={20} /> : <Send size={20} className="-rotate-[135deg]" />}
            </button>
        </form></>}
    </section>;
}

export default function Inbox({ tokenKey }) {
    const [branches, setBranches] = useState([]);
    const [inbox, choose] = useState('');
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        api.get('/branches').then(({ data }) => {
            const selected = sessionStorage.getItem(tokenKey === 'adminToken' ? 'adminBranch' : 'operationsBranch');
            setBranches(data.branches);
            choose(data.branches.some(b => b._id === selected) ? selected : data.current);
        }).catch(() => setFailed(true));
    }, [tokenKey]);
    if (failed) return <Notice>تعذر تحميل الفروع</Notice>;
    if (!inbox) return null;
    return <BranchInbox key={inbox} {...{ tokenKey, inbox, branches, choose }} />;
}

function BranchInbox({ tokenKey, inbox, branches, choose }) {
    const [id, select] = useState('');
    const [query, search] = useState('');
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState(null);
    const error = usePolling(async signal => {
        const data = await request(tokenKey, inbox, '?page=' + page + '&q=' + encodeURIComponent(query), signal);
        if (!signal.aborted) setRows(data);
    }, [tokenKey, inbox, page, query, id]);
    return <div dir="rtl" lang="ar" className={`text-slate-900 md:p-3 xl:p-5 [font-family:Tahoma,Arial,sans-serif] ${tokenKey === 'adminToken' ? 'h-[calc(100dvh-4rem)] lg:h-dvh' : 'h-full'}`}>
        <div className="flex h-full overflow-hidden border-slate-200 bg-white md:rounded-2xl md:border md:shadow-sm">
            <aside className={`${id ? 'hidden' : 'flex'} w-full shrink-0 flex-col border-slate-200 md:w-64 md:border-e md:flex lg:w-72 xl:w-84 2xl:w-96`}>
                <h1 className="flex min-h-18 items-center gap-3 px-5 text-xl font-bold">
                    <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><MessageCircle size={23} /></span>
                    واتساب
                </h1>
                <select aria-label="صندوق الوارد" className="mx-4 mb-3 rounded-xl border border-slate-200 p-2"
                    value={inbox} onChange={event => choose(event.target.value)}>
                    {branches.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
                    <option value="unassigned">غير معيّن · Unassigned</option>
                </select>
                <label className="mx-4 mb-4 flex items-center gap-2 rounded-xl bg-slate-100 px-3 text-slate-500 focus-within:ring-2 focus-within:ring-blue-200">
                    <Search size={18} className="shrink-0" />
                    <input aria-label="بحث بالاسم أو رقم الهاتف" placeholder="بحث بالاسم أو رقم الهاتف" value={query}
                        className="h-11 min-w-0 flex-1 text-base text-slate-900 outline-none placeholder:text-sm placeholder:text-slate-500 md:text-sm"
                        onChange={e => { search(e.target.value); setPage(1); setRows(null); }} />
                </label>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-slate-100">
                    {error && <Notice>{error}</Notice>}
                    {!error && !rows && <Loading />}
                    {!error && rows?.length === 0 && <div className="px-4 py-12 text-center text-sm text-slate-600">
                        <MessageCircle className="mx-auto mb-3 text-slate-400" size={30} />
                        {query ? 'لا توجد محادثات تطابق بحثك' : 'لا توجد محادثات بعد'}
                    </div>}
                    {rows?.map(row => <button key={row._id} onClick={() => select(row._id)} aria-pressed={id === row._id}
                        className={`flex w-full items-center gap-3 border-b border-s-3 border-b-slate-100 px-3 py-4 text-start xl:px-4 ${id === row._id
                            ? 'border-s-blue-600 bg-blue-50' : 'border-s-transparent hover:bg-slate-50'}`}>
                        <Avatar contact={row} />
                        <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                                <strong className="truncate text-[15px]"><bdi>{row.name || row.phone}</bdi></strong>
                                <time dateTime={row.lastAt} className={`shrink-0 text-xs ${row.unread > 0 ? 'font-bold text-emerald-700' : 'text-slate-500'}`}>{dateLabel(row.lastAt, true)}</time>
                            </span>
                            <span className="mt-1 flex items-center justify-between gap-2">
                                <span className={`truncate text-sm leading-6 ${row.unread > 0 ? 'font-semibold text-slate-800' : 'text-slate-500'}`}><bdi>{row.lastMessage}</bdi></span>
                                {row.unread > 0 && <span className="min-w-5 shrink-0 rounded-full bg-emerald-700 px-1.5 text-center text-xs leading-5 font-bold text-white">{row.unread}</span>}
                            </span>
                        </span>
                    </button>)}
                </div>
                <footer className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-sm font-semibold text-blue-700">
                    <button disabled={page === 1} onClick={() => setPage(page - 1)} className="flex items-center gap-1 rounded-lg px-2 py-3 enabled:hover:bg-blue-50 disabled:text-slate-400"><ChevronRight size={16} />السابق</button>
                    <span className="text-slate-600">{page}</span>
                    <button disabled={rows?.length !== 30} onClick={() => setPage(page + 1)} className="flex items-center gap-1 rounded-lg px-2 py-3 enabled:hover:bg-blue-50 disabled:text-slate-400">التالي<ChevronLeft size={16} /></button>
                </footer>
            </aside>
            {id ? <Thread key={id} {...{ id, tokenKey, inbox, branches, choose }} back={() => select('')} /> :
                <div className="hidden flex-1 flex-col items-center justify-center bg-slate-50 px-6 text-center md:flex">
                    <span className="mb-5 grid size-20 place-items-center rounded-full bg-blue-100/70 text-blue-600"><MessagesSquare size={38} strokeWidth={1.6} /></span>
                    <h2 className="text-xl font-bold">محادثات واتساب</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-600">اختر محادثة من القائمة لعرض الرسائل والرد عليها</p>
                </div>}
        </div>
    </div>;
}
