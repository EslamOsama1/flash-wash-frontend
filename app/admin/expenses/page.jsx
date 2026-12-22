'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { deletionPath, linkedSchedules, cairoDate, firstRecurrence, formatFirstDate } from '@/lib/monthlyExpense.mjs';

const categoryLabels = {
    cleaning_supplies: 'Cleaning Supplies',
    electricity: 'Electricity',
    water: 'Water',
    maintenance: 'Maintenance',
    salaries: 'Salaries',
    rent: 'Rent',
    other: 'Other',
};

const emptyForm = {
    title: '',
    category: 'cleaning_supplies',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    description: '',
};

export default function ExpensesPage() {
    const [deletion, setDeletion] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [stoppedSources, setStoppedSources] = useState([]);
    const [rules, setRules] = useState([]);
    const [mode, setMode] = useState('');
    const [expenses, setExpenses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [showForm, setShowForm] = useState(false);
    const [editingExpense, setEditingExpense] = useState(null);

    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);

    // Commission Settings
    const [workerCommission, setWorkerCommission] = useState('');
    const [cafeCommission, setCafeCommission] = useState('');
    const [savingSettings, setSavingSettings] = useState(false);

    // ==========================================
    // Fetch Expenses
    // ==========================================

    const fetchExpenses = () => api.get('/expenses')
        .then(res => {

            setStoppedSources(res.data?.stoppedSources || []);
            setRules(res.data?.rules || []);
            setExpenses(res.data?.expenses || []);
        }).catch(err => {
            console.error('Expenses error:', err);

            setError(
                err?.message || 'Failed to load expenses'
            );
        }).finally(() => setLoading(false));

    // ==========================================
    // Fetch Business Settings
    // ==========================================

    const fetchSettings = () => api.get('/business-settings')
        .then(res => {

            const settings = res.data?.settings;

            setWorkerCommission(settings?.workerCommission ?? '');
            setCafeCommission(settings?.cafeCommission ?? '');
        }).catch(err => {
            console.error('Business settings error:', err);

            setError(
                err?.message || 'Failed to load business settings'
            );
        });

    useEffect(() => {
        fetchExpenses();
        fetchSettings();
    }, []);

    // ==========================================
    // Form
    // ==========================================

    const choosingFirst = mode === 'enable' || form.repeat;
    const suggestion = choosingFirst ? firstRecurrence(form) : null;

    const handleChange = (e) => {
        const { name, value } = e.target;

        setForm((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    const openAddForm = () => {
        setMode('');
        setError('');
        setEditingExpense(null);
        setForm({ ...emptyForm, date: cairoDate() });
        setShowForm(true);
    };

    const toggleRule = async rule => {
        if (!window.confirm((rule.paused ? 'Resume ' : 'Pause ') + rule.title + '? Paused dates are skipped.')) return;
        setSaving(true);
        try {
            await api.patch('/expenses/' + rule._id + '/monthly', { paused: !rule.paused });
            setLoading(true);
            setError('');
            await fetchExpenses();
        } catch (err) {
            window.alert(err.message || 'Could not change schedule');
        } finally {
            setSaving(false);
        }
    };

    const openEditForm = (expense, action = '') => {
        setMode(action);
        setError('');
        setEditingExpense(expense);

        setForm({
            day: expense.day || 1,
            title: expense.title || '',
            category:
                expense.category || 'cleaning_supplies',
            amount: expense.amount ?? '',
            date: action === 'enable' ? cairoDate(expense.date) : expense.date
                ? new Date(expense.date)
                    .toISOString()
                    .split('T')[0]
                : new Date()
                    .toISOString()
                    .split('T')[0],
            description: expense.description || '',
        });

        setShowForm(true);
    };

    const closeForm = () => {
        if (saving) return;

        setShowForm(false);
        setEditingExpense(null);
        setForm(emptyForm);
    };

    // ==========================================
    // Save Expense
    // ==========================================

    const handleSubmit = async (e) => {
        e.preventDefault();

        try {
            setSaving(true);
            setError('');

            const payload = {
                title: form.title.trim(),
                category: form.category,
                amount: Number(form.amount),
                date: form.date,
                description: form.description.trim(),
            };

            if (!payload.title) {
                throw new Error(
                    'Expense title is required'
                );
            }

            if (!mode && (!payload.amount || payload.amount <= 0)) {
                throw new Error(
                    'Expense amount must be greater than 0'
                );
            }

            const recurrence = { day: Number(form.day ?? 1) };
            if (choosingFirst) {
                // The form may have stayed open past midnight in Cairo.
                const current = firstRecurrence(form);
                if (!current.valid) throw new Error('Enter a valid expense date and monthly day.');
                if (current.first !== suggestion.first) {
                    throw new Error('The first automatic expense date changed. Review the preview and save again.');
                }
                recurrence.first = current.first;
            }
            if (mode === 'enable') {
                await api.post('/expenses/' + editingExpense._id + '/monthly', recurrence);
            } else if (mode === 'rule') {
                const { title, amount, category, description } = payload;
                await api.patch('/expenses/' + editingExpense._id + '/monthly',
                    { title, amount, category, description, day: recurrence.day });
            } else if (editingExpense) {
                await api.patch(
                    `/expenses/${editingExpense._id}`,
                    payload
                );
            } else {
                if (form.repeat) payload.recurrence = recurrence;
                await api.post('/expenses', payload);
            }

            closeForm();
            setLoading(true);
            setError('');
            await fetchExpenses();
        } catch (err) {
            console.error('Save expense error:', err);

            setError(
                err?.message || 'Failed to save expense'
            );
        } finally {
            setSaving(false);
        }
    };

    // ==========================================
    // Save Commission Settings
    // ==========================================

    const handleSaveCommissionSettings = async (e) => {
        e.preventDefault();

        try {
            setSavingSettings(true);
            setError('');

            const workerValue = Number(workerCommission);
            const cafeValue = Number(cafeCommission);

            if (Number.isNaN(workerValue) || workerValue < 0) {
                throw new Error(
                    'Worker commission must be 0 or greater'
                );
            }

            if (Number.isNaN(cafeValue) || cafeValue < 0) {
                throw new Error(
                    'Cafe commission must be 0 or greater'
                );
            }

            const res = await api.patch(
                '/business-settings',
                {
                    workerCommission: workerValue,
                    cafeCommission: cafeValue,
                }
            );

            const settings = res.data?.settings;

            setWorkerCommission(settings?.workerCommission ?? 0);
            setCafeCommission(settings?.cafeCommission ?? 0);
        } catch (err) {
            console.error(
                'Save commission settings error:',
                err
            );

            setError(
                err?.message ||
                'Failed to save commission settings'
            );
        } finally {
            setSavingSettings(false);
        }
    };

    // ==========================================
    // Delete Expense
    // ==========================================

    const handleDelete = expense => {
        const schedules = linkedSchedules(expense, rules);
        if (schedules.length) {
            setDeletion({ expense, schedules, selected: schedules[0]._id });
        } else if (window.confirm('Delete "' + expense.title + '"?')) {
            deleteExpense(expense);
        }
    };

    const deleteExpense = async (expense, stopRule) => {
        if (deleting) return;
        setDeleting(true);
        try {
            setError('');
            await api.delete(deletionPath(expense, stopRule));
            setDeletion(null);
            setLoading(true);
            setError('');
            await fetchExpenses();
        } catch (err) {
            console.error('Delete expense error:', err);

            const message = err?.message || 'Failed to delete expense';
            if (deletion) setDeletion({ ...deletion, error: message });
            else setError(message);
        } finally {
            setDeleting(false);
        }
    };

    // ==========================================
    // Statistics
    // ==========================================

    const totalExpenses = expenses.reduce(
        (total, expense) =>
            total + (Number(expense.amount) || 0),
        0
    );

    const now = new Date();

    const thisMonthExpenses = expenses
        .filter((expense) => {
            const date = new Date(expense.date);

            return (
                date.getMonth() === now.getMonth() &&
                date.getFullYear() ===
                now.getFullYear()
            );
        })
        .reduce(
            (total, expense) =>
                total +
                (Number(expense.amount) || 0),
            0
        );

    // ==========================================
    // Loading
    // ==========================================

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-50 p-6 md:p-8" >
                <div className="flex min-h-[400px] items-center justify-center" >
                    <p className="text-lg text-slate-600" >
                        Loading expenses...
                    </p >
                </div >
            </div >
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 p-6 md:p-8" >

            {/* Header */}

            < div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between" >

                <div>
                    <h1 className="text-3xl font-bold text-slate-900">
                        Expense Management
                    </h1>

                    <p className="mt-1 text-slate-500" >
                        Manage business expenses and operating costs.
                    </p >
                </div >

                <button
                    onClick={openAddForm}
                    className="rounded-lg bg-slate-900 px-5 py-2.5 font-medium text-white transition hover:bg-slate-800"
                >
                    + Add Expense
                </button >

            </div >

            {/* Error */}

            {
                error && (
                    <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700" >
                        {error}
                    </div >
                )
            }

            {/* Commission Settings */}

            <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-5">
                    <h2 className="text-xl font-bold text-slate-900">
                        Commission Settings
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                        Set the commission amount applied to each completed wash order.
                    </p>
                </div>

                <form
                    onSubmit={handleSaveCommissionSettings}
                    className="grid grid-cols-1 gap-5 md:grid-cols-3 md:items-end"
                >
                    <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                            Worker Commission (EGP)
                        </label>

                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={workerCommission}
                            onChange={(e) =>
                                setWorkerCommission(e.target.value)
                            }
                            placeholder="e.g. 15"
                            disabled={savingSettings}
                            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 outline-none focus:border-slate-500"
                            required
                        />
                    </div>

                    <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                            Cafe Commission (EGP)
                        </label>

                        <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={cafeCommission}
                            onChange={(e) =>
                                setCafeCommission(e.target.value)
                            }
                            placeholder="e.g. 5"
                            disabled={savingSettings}
                            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 outline-none focus:border-slate-500"
                            required
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={savingSettings}
                        className="rounded-lg bg-slate-900 px-5 py-2.5 font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {savingSettings
                            ? 'Saving...'
                            : 'Save Commission Settings'}
                    </button>
                </form>
            </div>

            {/* Statistics */}

            <div className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" >

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" >
                    <p className="text-sm font-medium text-slate-500" >
                        Total Expenses
                    </p >

                    <h2 className="mt-3 text-3xl font-bold text-slate-900" >
                        {totalExpenses.toLocaleString()} EGP
                    </h2 >

                    <p className="mt-2 text-sm text-slate-500" >
                        All recorded expenses
                    </p >
                </div >

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" >
                    <p className="text-sm font-medium text-slate-500" >
                        This Month
                    </p >

                    <h2 className="mt-3 text-3xl font-bold text-slate-900" >
                        {thisMonthExpenses.toLocaleString()} EGP
                    </h2 >

                    <p className="mt-2 text-sm text-slate-500" >
                        Expenses this month
                    </p >
                </div >

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" >
                    <p className="text-sm font-medium text-slate-500" >
                        Expense Records
                    </p >

                    <h2 className="mt-3 text-3xl font-bold text-slate-900" >
                        {expenses.length}
                    </h2 >

                    <p className="mt-2 text-sm text-slate-500" >
                        Recorded transactions
                    </p >
                </div >

            </div >

            {/* Expenses Table */}

            < div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" >

                <div className="border-b border-slate-200 px-6 py-5" >
                    <h2 className="text-lg font-bold text-slate-900" >
                        Expenses
                    </h2 >

                    <p className="mt-1 text-sm text-slate-500" >
                        All business expenses
                    </p >
                </div >

                {
                    expenses.length === 0 ? (
                        <div className="px-6 py-16 text-center">
                            <p className="text-slate-500">
                                No expenses recorded yet.
                            </p>

                            <button
                                onClick={openAddForm}
                                className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                            >
                                Add First Expense
                            </button >
                        </div >
                    ) : (
                        <div className="overflow-x-auto" >

                            <table className="w-full min-w-[850px]" >

                                <thead>
                                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-sm text-slate-500">

                                        <th className="px-6 py-4 font-medium">
                                            Title
                                        </th>

                                        <th className="px-6 py-4 font-medium" >
                                            Category
                                        </th >

                                        <th className="px-6 py-4 font-medium" >
                                            Amount
                                        </th >

                                        <th className="px-6 py-4 font-medium" >
                                            Date
                                        </th >

                                        <th className="px-6 py-4 font-medium" >
                                            Description
                                        </th >

                                        <th className="px-6 py-4 text-right font-medium" >
                                            Actions
                                        </th >

                                    </tr >
                                </thead >

                                <tbody>

                                    {expenses.map((expense) => (
                                        <tr
                                            key={expense._id}
                                            className="border-b border-slate-100 last:border-0"
                                        >

                                            <td className="px-6 py-4 font-semibold text-slate-900">
                                                {expense.title}
                                            </td>

                                            <td className="px-6 py-4" >
                                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700" >
                                                    {
                                                        categoryLabels[
                                                        expense.category
                                                        ] ||
                                                        expense.category
                                                    }
                                                </span >
                                            </td >

                                            <td className="px-6 py-4 font-bold text-slate-900" >
                                                {
                                                    Number(
                                                        expense.amount
                                                    ).toLocaleString()
                                                }{' '}
                                                EGP
                                            </td >

                                            <td className="px-6 py-4 text-slate-600" >
                                                {
                                                    new Date(
                                                        expense.date
                                                    ).toLocaleDateString()
                                                }
                                            </td >

                                            <td className="max-w-[250px] px-6 py-4 text-sm text-slate-500" >
                                                {
                                                    expense.description ||
                                                    '—'
                                                }
                                            </td >

                                            <td className="px-6 py-4" >

                                                <div className="flex justify-end gap-2" >

                                                    {!stoppedSources.includes(expense._id) && !rules.some(rule => rule._id === expense._id) && (
                                                        <button className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700"
                                                            onClick={() => openEditForm(expense, 'enable')}>Repeat Monthly</button>
                                                    )}
                                                    <button
                                                        onClick={() =>
                                                            openEditForm(
                                                                expense
                                                            )
                                                        }
                                                        className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                                                    >
                                                        Edit
                                                    </button >

                                                    <button
                                                        onClick={() =>
                                                            handleDelete(
                                                                expense
                                                            )
                                                        }
                                                        className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-100"
                                                    >
                                                        Delete
                                                    </button >

                                                </div >

                                            </td >

                                        </tr >
                                    ))
                                    }

                                </tbody >

                            </table >

                        </div >
                    )}

            </div >

            <section className="my-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900">Recurring Expenses</h2>
                <p className="my-2 text-sm text-slate-500">Schedules use Cairo time. Editing or deleting a recorded expense leaves its schedule unchanged.</p>
                {loading ? 'Loading schedules...' : !rules.length && 'No monthly expenses yet.'}
                {rules.map(rule => (
                    <div key={rule._id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-4 text-sm text-slate-700">
                        <div className="min-w-0 break-words"><strong>{rule.title}</strong><br />{categoryLabels[rule.category]} - {rule.amount.toLocaleString()} EGP</div>
                        <div>Day {rule.day} - {rule.paused ? 'Paused' : 'Active - Next ' + rule.next}</div>
                        <div className="flex flex-wrap gap-2">
                            <button disabled={saving} className="rounded-lg border px-3 py-2" onClick={() => openEditForm(rule, 'rule')}>Edit schedule</button>
                            <button disabled={saving} className="rounded-lg bg-slate-900 px-3 py-2 text-white" onClick={() => toggleRule(rule)}>{rule.paused ? 'Resume' : 'Pause'}</button>
                        </div>
                    </div>
                ))}
            </section>

            {deletion && (
                <dialog
                    ref={node => { if (node && !node.open) node.showModal(); }}
                    onCancel={event => {
                        event.preventDefault();
                        if (!deleting) setDeletion(null);
                    }}
                    aria-labelledby="delete-title"
                    className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-black/40"
                >
                    <h2 id="delete-title" className="break-words text-xl font-bold">Delete {deletion.expense.title}?</h2>
                    <p className="my-3 text-sm text-slate-600">
                        Delete only this expense to keep the schedule unchanged. Stopping recurrence is permanent. All other recorded expenses will stay.
                    </p>
                    <fieldset disabled={deleting} className="min-w-0 space-y-3 text-sm font-medium disabled:opacity-60">
                        {deletion.schedules.length > 1 ? (
                            <label className="block">Schedule to stop
                                <select className="mt-1 w-full rounded-lg border p-2" value={deletion.selected}
                                    onChange={e => setDeletion({ ...deletion, selected: e.target.value })}>
                                    {deletion.schedules.map(rule => (
                                        <option key={rule._id} value={rule._id}>
                                            {rule._id === deletion.expense._id ? 'Started here' : 'Generated this expense'} - {rule.title}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        ) : (
                            <p className="break-words">Monthly schedule: {deletion.schedules[0].title}</p>
                        )}
                        {deletion.error && <p role="alert" className="text-red-600">{deletion.error}</p>}
                        {deleting && <p role="status">Deleting...</p>}
                        <button className="w-full rounded-lg bg-slate-900 p-3 text-white"
                            onClick={() => deleteExpense(deletion.expense)}>Delete Expense Only</button>
                        <button className="w-full rounded-lg bg-red-600 p-3 text-white"
                            onClick={() => deleteExpense(deletion.expense, deletion.selected)}>Delete &amp; Stop Recurrence</button>
                        <button className="w-full rounded-lg border border-slate-200 p-3"
                            onClick={() => setDeletion(null)}>Cancel</button>
                    </fieldset>
                </dialog>
            )}

            {/* Add / Edit Modal */}

            {
                showForm && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" >

                        <div className="max-h-[90dvh] min-w-0 overflow-y-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl" >

                            <div className="mb-6 flex items-center justify-between" >

                                <div>
                                    <h2 className="text-xl font-bold text-slate-900">
                                        {mode === 'enable' ? 'Repeat Monthly' : mode === 'rule' ? 'Edit schedule' : editingExpense
                                            ? 'Edit Expense'
                                            : 'Add Expense'}
                                    </h2>

                                    <p className="mt-1 text-sm text-slate-500" >
                                        Enter the expense details.
                                    </p >
                                </div >

                                <button
                                    onClick={closeForm}
                                    className="text-xl text-slate-400 hover:text-slate-700"
                                >
                                    ×
                                </button >

                            </div >

                            <form
                                onSubmit={handleSubmit}
                                className="space-y-4"
                            >

                                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                                {mode === 'enable' && <p className="break-words font-semibold">{form.title} - {form.amount} EGP</p>}
                                <fieldset hidden={mode === 'enable'} disabled={mode === 'enable'} className="min-w-0 space-y-4">
                                <div>
                                    <label className="mb-2 block text-sm font-medium text-slate-700">
                                        Title
                                    </label>

                                    <input
                                        type="text"
                                        name="title"
                                        value={form.title}
                                        onChange={handleChange}
                                        placeholder="e.g. Cleaning supplies"
                                        className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 outline-none focus:border-slate-500"
                                        required
                                    />
                                </div >

                                <div>
                                    <label className="mb-2 block text-sm font-medium text-slate-700">
                                        Category
                                    </label>

                                    <select
                                        name="category"
                                        value={form.category}
                                        onChange={handleChange}
                                        className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 outline-none focus:border-slate-500"
                                    >
                                        {
                                            Object.entries(
                                                categoryLabels
                                            ).map(
                                                ([
                                                    value,
                                                    label,
                                                ]) => (
                                                    <option
                                                        key={
                                                            value
                                                        }
                                                        value={
                                                            value
                                                        }
                                                    >
                                                        {label}
                                                    </option>
                                                )
                                            )
                                        }
                                    </select >
                                </div >

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" >

                                    <div>
                                        <label className="mb-2 block text-sm font-medium text-slate-700">
                                            Amount
                                        </label>

                                        <input
                                            type="number"
                                            name="amount"
                                            value={
                                                form.amount
                                            }
                                            onChange={
                                                handleChange
                                            }
                                            min="0"
                                            step="0.01"
                                            placeholder="0"
                                            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 outline-none focus:border-slate-500"
                                            required
                                        />
                                    </div >

                                    <div hidden={!!mode}><label className="mb-2 block text-sm font-medium text-slate-700">
                                            Date
                                        </label>

                                        <input
                                            type="date"
                                            name="date"
                                            value={
                                                form.date
                                            }
                                            onChange={
                                                handleChange
                                            }
                                            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 outline-none focus:border-slate-500"
                                            required
                                        />
                                    </div >

                                </div >

                                <div>
                                    <label className="mb-2 block text-sm font-medium text-slate-700">
                                        Description
                                    </label>

                                    <textarea
                                        name="description"
                                        value={
                                            form.description
                                        }
                                        onChange={
                                            handleChange
                                        }
                                        rows={3}
                                        placeholder="Optional description"
                                        className="w-full resize-none rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 outline-none focus:border-slate-500"
                                    />
                                </div >

                                </fieldset>
                                {!editingExpense && (
                                    <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                                        <input type="checkbox" checked={!!form.repeat} onChange={e => setForm({ ...form, repeat: e.target.checked })} />
                                        Repeat Monthly
                                    </label>
                                )}
                                {(mode || form.repeat) && (
                                    <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-800">
                                        <label className="block">Monthly recurrence day
                                            <input required className="mt-1 block w-full rounded-lg border bg-white p-2" type="number" min="1" max="31" name="day" value={form.day ?? 1} onChange={handleChange} />
                                        </label>
                                        {choosingFirst && (
                                            <p aria-live="polite" className={suggestion.valid ? 'font-semibold' : 'text-red-600'}>
                                                {suggestion.valid
                                                    ? 'First automatic expense: ' + formatFirstDate(suggestion.first)
                                                    : 'Enter the expense date and a monthly day from 1 to 31.'}
                                            </p>
                                        )}
                                        {mode === 'rule' && <p>Only future expenses change. Short months use the last day.</p>}
                                    </div>
                                )}
                                <div className="flex flex-wrap justify-end gap-3 pt-4" >

                                    <button
                                        type="button"
                                        onClick={
                                            closeForm
                                        }
                                        disabled={saving}
                                        className="rounded-lg border border-slate-200 px-5 py-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                    >
                                        Cancel
                                    </button >

                                    <button
                                        type="submit"
                                        disabled={saving}
                                        className="rounded-lg bg-slate-900 px-5 py-2.5 font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {
                                            saving
                                                ? 'Saving...'
                                                : mode ? 'Confirm' : editingExpense
                                                    ? 'Update Expense'
                                                    : 'Add Expense'
                                        }
                                    </button >

                                </div >

                            </form >

                        </div >

                    </div >
                )
            }

        </div >
    );
}
