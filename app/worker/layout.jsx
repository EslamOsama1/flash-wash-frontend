'use client';

import { useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import WorkerLogout from '@/components/worker/WorkerLogout';

function subscribeToWorker(onChange) {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

function readWorkerName() {
  try {
    if (!window.localStorage.getItem('workerToken')?.trim()) return '';
    const worker = JSON.parse(window.localStorage.getItem('worker'));
    return typeof worker?.name === 'string' ? worker.name.trim() : '';
  } catch {
    return '';
  }
}

const anonymous = () => '';

export default function WorkerLayout({ children }) {
  // The layout stays mounted when login redirects to the dashboard.
  const login = usePathname() === '/worker/login';
  const name = useSyncExternalStore(subscribeToWorker, login ? anonymous : readWorkerName, anonymous);

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col" >
      <header className="bg-white border-b border-gray-200 px-4 py-4 sticky top-0 z-10 shadow-sm" >
        <div dir="rtl" className="max-w-3xl mx-auto w-full flex items-center justify-between gap-3">
          <h1 lang="ar" className="min-w-0 flex-1 truncate text-right text-xl font-bold text-gray-900" title={name || undefined}>
            أهلاً{name && <>، <bdi>{name}</bdi></>}
          </h1>
          <div className="shrink-0">
            <WorkerLogout />
          </div>
        </div>
      </header >

      <main className="flex-1 p-4 md:p-6 max-w-3xl mx-auto w-full" >
        {children}
      </main >
    </div >
  );
}