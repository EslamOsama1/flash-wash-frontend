'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { attentionChannel, createDashboard, notifyOrderChange } from '@/lib/adminDashboard.mjs';

const DashboardContext = createContext(null);
export const useAdminDashboard = () => useContext(DashboardContext);

export default function AdminDashboardProvider({ children }) {
    const pathname = usePathname();
    if (pathname === '/admin/login') {
        return <DashboardContext.Provider value={{ count: 0 }}>{children}</DashboardContext.Provider>;
    }
    const details = pathname === '/admin' || pathname === '/admin/needs-attention';
    return <DashboardSession details={details}>{children}</DashboardSession>;
}

function DashboardSession({ children, details }) {
    const [snapshot, setSnapshot] = useState({ data: null, refreshing: false, error: '' });
    const [dashboard] = useState(() => createDashboard(api.get, setSnapshot));

    useEffect(() => {
        if (!localStorage.getItem('adminToken')) return;
        const start = () => {
            if (document.hidden) dashboard.stop();
            else dashboard.start(details);
        };
        const channel = typeof BroadcastChannel !== 'undefined'
            ? new BroadcastChannel(attentionChannel) : null;
        if (channel) channel.onmessage = () => dashboard.invalidate();
        start();
        document.addEventListener('visibilitychange', start);
        return () => {
            document.removeEventListener('visibilitychange', start);
            channel?.close();
            dashboard.stop();
        };
    }, [dashboard, details]);

    const { data, error, refreshing } = snapshot;
    const value = {
        count: data?.stats.needsAttention ?? 0,
        stats: {
            pending: 0, needsAttention: 0, waiting: 0, washing: 0, completed: 0, late: 0,
            ...data?.stats,
        },
        orders: data?.needsAttentionOrders ?? [],
        cancellationRequests: data?.cancellationRequests ?? [],
        loading: !data?.needsAttentionOrders && !error,
        refreshing,
        error,
        refresh: dashboard.refresh,
        invalidate: dashboard.invalidate,
        resolveOrder(id) {
            dashboard.resolveOrder(id);
            notifyOrderChange();
        },
    };
    return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}
