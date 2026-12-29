'use client';

import { useState } from 'react';
import { comparisonColumns, reportSheets } from '@/lib/reportSheets.mjs';

const showExcelExport = false;

export default function ReportScope({ kind, data, onChange, loading }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);
    async function download() {
        setSaving(true);
        setError(false);
        try {
            const write = (await import('write-excel-file/browser')).default;
            await write(reportSheets(data, kind), { worker: false }).toFile('flash-wash-' + kind + '-' + data.scope + '-' + data.period + '.xlsx');
        } catch {
            setError(true);
        } finally {
            setSaving(false);
        }
    }

    return <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-sm font-semibold">Report scope
                <select className="ml-3 rounded-lg border border-slate-300 p-2" value={data?.scope || 'branch'}
                    disabled={loading} onChange={event => onChange(event.target.value)}>
                    <option value="branch">Selected branch</option>
                    <option value="all">All branches</option>
                    <option value="compare">Compare branches</option>
                </select>
            </label>
            <span className="text-sm text-slate-600">{data?.branchName}</span>
            {showExcelExport && <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                disabled={!data || saving || loading} onClick={download}>{saving ? 'Exporting...' : 'Export Excel'}</button>}
        </div>
        {showExcelExport && error && <p role="alert" className="text-sm text-red-700">Excel export failed. Please try again.</p>}
        {data?.comparison && <div className="mt-4 overflow-auto">
            <table className="w-full whitespace-nowrap text-right text-sm">
                <thead className="bg-slate-50 text-slate-600"><tr>{Object.values(comparisonColumns).map(title =>
                    <th key={title} className="p-3 first:text-left">{title}</th>)}</tr></thead>
                <tbody>{data.comparison.map(row => <tr key={row.id} className="border-t border-slate-100">
                    {Object.keys(comparisonColumns).map(key => <td key={key} className="p-3 first:text-left first:font-semibold">
                        {key === 'name' ? row.name : key === 'averageRating' && !row.ratedOrders ? '-' :
                            row[key].toLocaleString('en-EG', { maximumFractionDigits: 2 })}
                    </td>)}
                </tr>)}</tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">The dashboard below shows combined results for all branches.</p>
        </div>}
    </section>;
}
