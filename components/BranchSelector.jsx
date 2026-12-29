'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export function openBranch(branch, role = 'admin', path) {
    sessionStorage.setItem(role + 'Branch', branch._id);
    // Remount existing page state, including data caches, modals and pollers.
    if (path) window.location.assign(path);
    else window.location.reload();
}

export default function BranchSelector({ role = 'admin' }) {
    const [branches, setBranches] = useState([]);
    const [selected, setSelected] = useState('');
    const [error, setError] = useState(false);

    useEffect(() => {
        let active = true;
        api.get('/branches').then(({ data }) => {
            if (!active) return;
            const chosen = sessionStorage.getItem(role + 'Branch') || data.current;
            setBranches(data.branches);
            setSelected(chosen);
        }).catch(() => { if (active) setError(true); });
        return () => { active = false; };
    }, [role]);

    return (
        <label className="mb-5 block text-xs font-semibold text-slate-500">
            Current branch
            <select className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-900"
                value={selected} disabled={!branches.length}
                onChange={event => openBranch(branches.find(b => b._id === event.target.value), role)}>
                {!branches.some(b => b._id === selected) &&
                    <option disabled value={selected}>{error ? 'Unable to load branches' : selected ? 'Select a branch' : 'Loading...'}</option>}
                {branches.map(branch => (
                    <option key={branch._id} value={branch._id}>
                        {branch.name}{branch.isActive ? '' : ' (inactive)'}
                    </option>
                ))}
            </select>
        </label>
    );
}
