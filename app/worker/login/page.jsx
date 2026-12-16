'use client';

import { saveWorkerSession } from '@/lib/workerSession.mjs';
import { useRef, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

export default function WorkerLoginPage() {
    const router = useRouter();

    const request = useRef(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (new URLSearchParams(location.search).has('expired')) {
            queueMicrotask(() => setError('Your session ended. Please sign in again.'));
        }
        return () => request.current?.abort();
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (request.current) return;
        const form = new FormData(event.currentTarget);
        const controller = new AbortController();
        request.current = controller;
        const timer = setTimeout(() => controller.abort(), 15000);
        setError('');
        setLoading(true);
        try {
            const result = await api.post('/workers/login', {
                phone: form.get('phone').trim(),
                password: form.get('password'),
            }, controller.signal);
            if (controller.signal.aborted) throw new Error();
            saveWorkerSession(result);
            router.replace('/worker');
        } catch (err) {
            if (controller.signal.aborted) setError('Login timed out. Check your connection and retry.');
            else if (err.status === 401) setError('Incorrect phone number or password.');
            else if (err.status === 403) setError('This account is inactive. Contact your administrator.');
            else if (err.status === 409) setError('Phone number conflict. Contact your administrator.');
            else if (err.status >= 500) setError('The service is unavailable. Please try again later.');
            else if (err.name === 'TypeError') setError('Cannot reach the service. Check your connection and retry.');
            else setError(err.message || 'Unable to sign in. Please try again.');
            request.current = null;
            setLoading(false);
        } finally {
            clearTimeout(timer);
        }
    };

    return (
        <div className="min-h-screen min-h-dvh flex items-center justify-center bg-slate-100 px-3 py-4 sm:px-6" >
            <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-8 shadow-lg" >

                {/* HEADER */}
                <div className="mb-5 text-center sm:mb-8" >
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-900 text-2xl text-white" >
                        👷
                    </div >

                    <h1 className="text-3xl font-bold text-slate-900" >
                        Worker Login
                    </h1 >

                    <p className="mt-2 text-sm text-slate-500" >
                        Sign in to access your work dashboard
                    </p >
                </div >

                {/* ERROR */}
                {
                    error && (
                        <div role="alert" className="mb-5 break-words rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600" >
                            {error}
                        </div >
                    )
                }

                {/* FORM */}
                <form
                    onSubmit={handleSubmit}
                    className="space-y-5"
                >

                    {/* PHONE */}
                    <div >
                        <label htmlFor="worker-phone" className="mb-2 block text-sm font-medium text-slate-700" >
                            Phone Number
                        </label >

                        <input
                            type="tel"
                            id="worker-phone" name="phone" autoComplete="username" inputMode="tel"
                            placeholder="01012345678"
                            required
                            disabled={loading}
                            className="w-full min-w-0 text-base rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-500 disabled:bg-slate-100"
                        />
                    </div >

                    {/* PASSWORD */}
                    <div >
                        <label htmlFor="worker-password" className="mb-2 block text-sm font-medium text-slate-700" >
                            Password
                        </label >

                        <input
                            type="password"
                            id="worker-password" name="password" autoComplete="current-password"
                            placeholder="Enter your password"
                            required
                            disabled={loading}
                            className="w-full min-w-0 text-base rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-500 disabled:bg-slate-100"
                        />
                    </div >

                    {/* BUTTON */}
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full rounded-lg bg-slate-900 px-4 py-3 font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {
                            loading
                                ? 'Logging in...'
                                : 'Login'
                        }
                    </button >

                </form >
            </div >
        </div >
    );
}