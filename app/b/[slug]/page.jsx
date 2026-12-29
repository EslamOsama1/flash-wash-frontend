'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import CustomerFlow from '@/components/customer/CustomerFlow';
import { api } from '@/lib/api';

export default function BranchBooking() {
    const { slug } = useParams();
    return <Booking key={slug} />;
}

function Booking() {
    const [branch, setBranch] = useState(null);
    const [error, setError] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        api.get('/booking', { signal: controller.signal }).then(({ data }) => setBranch(data))
            .catch(() => { if (!controller.signal.aborted) setError(true); });
        return () => controller.abort();
    }, []);
    return (
        <main className="min-h-screen bg-gray-50 p-4 md:p-8">
            <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl bg-white shadow-sm">
                <div dir="rtl" className="px-5 py-3 text-center font-semibold text-slate-800">
                    {error ? 'تعذر فتح الفرع' : branch?.name || 'جار التحميل...'}
                    {branch && !branch.isActive && <p className="text-sm text-amber-700">الفرع مغلق للطلبات الجديدة</p>}
                </div>
                {branch && <CustomerFlow />}
            </div>
        </main>
    );
}
