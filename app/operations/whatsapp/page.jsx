'use client';

import { useEffect, useRef } from 'react';
import Inbox from '@/components/WhatsAppInbox';

export default function Page() {
    const panel = useRef(null);

    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;

        // Some mobile keyboards shrink only the visual viewport.
        const resize = () => {
            if (viewport.scale === 1) {
                panel.current.style.setProperty('--visible-height', viewport.height + 'px');
            }
        };
        resize();
        viewport.addEventListener('resize', resize);
        return () => viewport.removeEventListener('resize', resize);
    }, []);

    return (
        <div ref={panel} className="h-[calc(var(--visible-height,100dvh)-3.5rem)] lg:h-[var(--visible-height,100dvh)]">
            <Inbox tokenKey="operationalManagerToken" />
        </div>
    );
}
