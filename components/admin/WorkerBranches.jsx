'use client';

import { useState } from 'react';
import { api } from '@/lib/api';

export default function WorkerBranches({ worker }) {
    const [details, setDetails] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const path = '/workers/' + worker._id;

    async function show() {
        setBusy(true);
        setError('');
        try {
            const [list, earnings] = await Promise.all([api.get('/branches'), api.get(path + '/earnings')]);
            setDetails({ ...earnings.data, targets: list.data.branches.filter(b => b._id !== worker.branchId) });
        } catch (err) {
            alert(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function transfer(event) {
        event.preventDefault();
        const targetBranchId = new FormData(event.currentTarget).get('target');
        if (!confirm('Transfer ' + worker.name + ' to ' + details.targets.find(b => b._id === targetBranchId).name + '? They will need to sign in again.')) return;
        setBusy(true);
        try {
            await api.post(path + '/transfer', { targetBranchId });
            window.location.reload();
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    }

    return (
        <>
            <button type="button" disabled={busy} onClick={show} className="text-sm font-medium text-blue-600">Branches</button>
            {details && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4 text-left">
                <form role="dialog" aria-label="Worker branches" onSubmit={transfer}
                    className="max-h-[85vh] w-full max-w-md space-y-4 overflow-auto whitespace-normal rounded-xl bg-white p-6 text-slate-900 shadow-lg">
                    <h2 className="text-lg font-semibold">{worker.name}</h2>
                    <p>All-time earnings across branches <strong>{details.total.toFixed(2)} EGP</strong></p>
                    {details.earnings.map((item, i) => <p key={i} className="flex justify-between text-slate-600">
                        {item.name}<span>{item.amount.toFixed(2)} EGP</span>
                    </p>)}
                    {error && <p role="alert" className="text-red-700">{error}</p>}
                    {!!details.targets.length && <select aria-label="Transfer destination" name="target" required defaultValue=""
                        className="w-full rounded-lg border border-slate-300 p-3">
                        <option value="" disabled>Transfer to another branch</option>
                        {details.targets.map(b => <option key={b._id} value={b._id}>{b.name}{!b.isActive && ' (inactive)'}</option>)}
                    </select>}
                    <div className="flex justify-end gap-4">
                        <button type="button" disabled={busy} onClick={() => setDetails(null)}>Close</button>
                        {!!details.targets.length && <button disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-white">Transfer</button>}
                    </div>
                </form>
            </div>}
        </>
    );
}
