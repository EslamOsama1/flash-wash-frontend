'use client';

import { useRef } from 'react';
import { useRouter } from 'next/navigation';

export default function WorkerLogout() {
    const router = useRouter();

    const dialog = useRef(null);

    const handleLogout = () => {
        if (!dialog.current?.open) return;
        dialog.current.close();

        localStorage.removeItem('workerToken');
        localStorage.removeItem('worker');

        document.cookie =
            'workerToken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';

        router.push('/worker/login');
    };

    return (
        <>
            <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => dialog.current?.showModal()}
                className="rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-600"
            >
                Logout
            </button>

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
                            onClick={handleLogout}
                            className="min-h-12 flex-1 rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
                        >
                            تسجيل الخروج
                        </button>
                    </div>
                </div>
            </dialog>
        </>
    );
}