'use client';

import { clearWorkerSession } from '@/lib/workerSession.mjs';
import { api } from '@/lib/api';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function WorkerLogout() {
    const router = useRouter();

    const dialog = useRef(null);

    const pending = useRef(null);
    const verifiedWorker = useRef(null);
    const [checking, setChecking] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => () => pending.current?.abort(), []);

    const verifyLogout = async (confirming) => {
        if (pending.current || dialog.current?.open !== confirming) return;
        const controller = new AbortController();
        pending.current = controller;
        const timer = setTimeout(() => controller.abort(), 15000);
        setChecking(true);
        setError('');
        try {
            const worker = localStorage.getItem('workerToken');
            const options = { cache: 'no-store', signal: controller.signal };
            const [attendanceResult, washResult] = await Promise.allSettled([
                api.get('/attendance/me', options),
                api.get('/Orders/my-active-wash', options),
            ]);
            if (!dialog.current || (confirming && !dialog.current.open)) return;
            const attendance = attendanceResult.value?.data?.attendance;
            const wash = washResult.value?.data?.washOrder;
            if (!worker || worker !== localStorage.getItem('workerToken') ||
                (confirming && worker !== verifiedWorker.current)) {
                throw new Error('Unverified worker state');
            }

            // A confirmed wash blocks logout even if attendance is unavailable.
            if (wash?.status === 'washing') {
                dialog.current.close();
                setError('يجب إنهاء عمليات الغسيل الجارية أولاً');
            } else if (wash !== null) {
                dialog.current.close();
                setError('تعذر التحقق من عمليات الغسيل. حاول مرة أخرى.');
            } else if (controller.signal.aborted || (attendance !== null && !attendance?.checkIn?.time)) {
                throw new Error('Unverified attendance');
            } else if (attendance && !attendance.checkOut?.time) {
                dialog.current.close();
                setError('يجب تسجيل الانصراف أولاً');
            } else if (!confirming) {
                verifiedWorker.current = worker;
                dialog.current.showModal();
            } else {
                dialog.current.close();
                clearWorkerSession();
                router.replace('/worker/login');
            }
        } catch {
            if (!dialog.current || (confirming && !dialog.current.open)) return;
            dialog.current.close();
            setError('تعذر التحقق من حالة العمل. اضغط على تسجيل الخروج للمحاولة مرة أخرى.');
        } finally {
            clearTimeout(timer);
            controller.abort();
            pending.current = null;
            setChecking(false);
        }
    };

    return (
        <>
            <button
                type="button"
                aria-haspopup="dialog"
                disabled={checking}
                onClick={() => verifyLogout(false)}
                className="rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-600"
            >
                {checking ? 'جارٍ التحقق…' : 'Logout'}
            </button>
            {error && (
                <div role="alert" lang="ar" dir="rtl"
                    className="absolute inset-x-3 top-full mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow">
                    {error}
                    <button type="button" aria-label="إغلاق" className="px-2 text-xl" onClick={() => setError('')}>×</button>
                </div>
            )}

            <dialog
                ref={dialog}
                lang="ar"
                dir="rtl"
                aria-labelledby="worker-logout-title"
                aria-describedby="worker-logout-message"
                onClick={event => {
                    if (event.target === event.currentTarget) dialog.current.close();
                }}
                className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-0 text-right shadow-xl backdrop:bg-slate-900/50"
            >
                <div className="p-5 sm:p-6">
                    <h2 id="worker-logout-title" className="text-xl font-bold text-slate-900">
                        تسجيل الخروج
                    </h2>
                    <p id="worker-logout-message" className="mt-3 text-sm leading-7 text-slate-600">
                        هل أنت متأكد من تسجيل الخروج؟
                    </p>
                    <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row-reverse">
                        <button
                            type="button"
                            onClick={() => dialog.current.close()}
                            className="min-h-12 flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                            إلغاء
                        </button>
                        <button
                            type="button"
                            disabled={checking}
                            onClick={() => verifyLogout(true)}
                            className="min-h-12 flex-1 rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
                        >
                            {checking ? 'جارٍ التحقق…' : 'تسجيل الخروج'}
                        </button>
                    </div>
                </div>
            </dialog>
        </>
    );
}
