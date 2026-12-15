'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import OperationsSidebar from './components/OperationsSidebar';
import './operations.css';

export default function OperationsLayout({ children }) {
  const pathname = usePathname();
  const drawer = useRef(null);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)');
    const close = () => drawer.current?.close();
    close();
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, [pathname]);

  if (pathname === '/operations/login') return children;

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 lg:flex-row">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-3 lg:hidden">
        <button aria-label="Open navigation" aria-haspopup="dialog"
          className="grid size-11 place-items-center rounded-xl bg-slate-100"
          onClick={() => drawer.current.showModal()}>
          <Menu />
        </button>
        <div>
          <strong className="block text-slate-900">Flash Wash</strong>
          <p className="text-xs text-slate-600">Operational Manager</p>
        </div>
      </header>
      <dialog ref={drawer} aria-label="Operations navigation"
        className="operations-drawer fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[90vw] bg-white backdrop:bg-slate-950/50"
        onClick={event => {
          if (event.target === event.currentTarget || event.target.closest('a, button')) drawer.current.close();
        }}>
        <button aria-label="Close navigation" className="absolute right-2 top-3 grid size-11 place-items-center">
          <X />
        </button>
        <OperationsSidebar mobile />
      </dialog>
      <div className="hidden shrink-0 lg:flex"><OperationsSidebar /></div>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
