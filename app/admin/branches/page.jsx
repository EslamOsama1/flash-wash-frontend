'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { bookingUrl } from '@/lib/booking.mjs';
import { openBranch } from '@/components/BranchSelector';

const input = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';
const action = 'rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const primary = 'rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';

export default function BranchesPage() {
    const [branches, setBranches] = useState(null);
    const [editing, setEditing] = useState(null);
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        api.get('/branches').then(({ data }) => setBranches(data.branches))
            .catch(err => setError(err.message));
    }, []);

    async function share(branch, download) {
        const url = bookingUrl(window.location.origin, branch);
        try {
            if (!download) {
                await navigator.clipboard.writeText(url);
                setCopied(branch._id);
                setError('');
                return;
            }
            const QRCode = (await import('qrcode')).default;
            const link = document.createElement('a');
            link.href = await QRCode.toDataURL(url, { width: 1024, margin: 4, errorCorrectionLevel: 'M' });
            link.download = branch.slug + '-booking.png';
            link.click();
        } catch {
            if (!download) window.prompt('Copy booking link', url);
            else setError('Unable to download QR code.');
        }
    }

    async function change(request, removed) {
        setBusy(true);
        setError('');
        try {
            await request();
            if (removed && sessionStorage.getItem('adminBranch') === removed) {
                sessionStorage.removeItem('adminBranch');
            }
            window.location.reload();
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    }

    function save(event) {
        event.preventDefault();
        const body = Object.fromEntries(new FormData(event.currentTarget));
        change(() => editing._id ? api.patch('/branches/' + editing._id, body) : api.post('/branches', body));
    }

    return (
        <div className="mx-auto max-w-6xl space-y-6 p-5 pt-20 lg:p-8">
            <header className="flex items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-slate-900">Branches</h1>
                <button className={primary} disabled={busy || !branches} onClick={() => setEditing({})}>Add branch</button>
            </header>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
            {editing && (
                <form key={editing._id || 'new'} onSubmit={save} className="space-y-4 rounded-xl bg-white p-6 shadow-sm">
                    <h2 className="font-semibold text-slate-900">{editing._id ? 'Edit branch' : 'New branch'}</h2>
                    <div className="grid gap-4 text-sm font-medium text-slate-700 sm:grid-cols-3">
                        {['name', 'address', 'phone'].map(field => (
                            <label key={field} className="capitalize">{field}
                                <input className={input} name={field} type={field === 'phone' ? 'tel' : 'text'}
                                    required={!editing._id || field === 'name'} defaultValue={editing[field] || ''} />
                            </label>
                        ))}
                    </div>
                    {!editing._id && <label className="block text-sm text-slate-700">Initial setup
                        <select name="copyFrom" className={input}>
                            <option value="">Empty branch with default settings</option>
                            {branches.map(b => <option key={b._id} value={b._id}>Copy packages, hours, commissions and payment accounts from {b.name}</option>)}
                        </select>
                    </label>}
                    <div className="flex gap-2">
                        <button className={primary} disabled={busy}>Save branch</button>
                        <button type="button" className={action} disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                </form>
            )}
            {!branches && !error && <p>Loading branches...</p>}
            {branches?.map(b => (
                <section key={b._id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white p-5 shadow-sm">
                    <div>
                        <h2 className="font-semibold text-slate-900">{b.name} {b.isMain && <span className="text-sm text-blue-600">(Main)</span>}</h2>
                        <p className="my-1 text-sm text-slate-500">{[b.address, b.phone].filter(Boolean).join(' | ')}</p>
                        <span className={b.isActive ? 'text-sm text-emerald-700' : 'text-sm text-amber-700'}>{b.isActive ? 'Active' : 'Inactive'}</span>
                    </div>
                    <fieldset disabled={busy} className="flex flex-wrap gap-2">
                        <button className={action} onClick={() => share(b, false)}>{copied === b._id ? 'Link copied' : 'Copy link'}</button>
                        <button className={action} onClick={() => share(b, true)}>Download QR</button>
                        <button className={primary} onClick={() => openBranch(b, 'admin', '/admin')}>Open</button>
                        <button className={action} onClick={() => { setEditing(b); window.scrollTo(0, 0); }}>Edit</button>
                        <button className={action} onClick={() => {
                            if (!b.isActive || confirm('Stop new bookings at ' + b.name + '? Existing orders can finish.')) {
                                change(() => api.patch('/branches/' + b._id, { isActive: !b.isActive }));
                            }
                        }}>{b.isActive ? 'Deactivate' : 'Reactivate'}</button>
                        {!b.isMain && <button className="px-2 text-sm font-medium text-red-600" onClick={() => {
                            if (confirm('Permanently delete ' + b.name + ' and its packages and settings?')) {
                                change(() => api.delete('/branches/' + b._id), b._id);
                            }
                        }}>Delete</button>}
                    </fieldset>
                </section>
            ))}
        </div>
    );
}
