const cairo = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' });
const preview = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long', timeZone: 'Africa/Cairo',
});

export const cairoDate = (value = new Date()) => cairo.format(new Date(value));
export const formatFirstDate = date => preview.format(new Date(date));

// Use UTC for calendar arithmetic so daylight saving never shifts a day.
function occurrence(date, day, offset = 0) {
    const [year, month] = date.split('-').map(Number);
    const end = new Date(Date.UTC(year, month + offset, 0));
    end.setUTCDate(Math.min(day, end.getUTCDate()));
    return end.toISOString().slice(0, 10);
}

export function firstRecurrence(form, today = cairoDate()) {
    const day = Number(form.day ?? 1);
    if (!form.date || !Number.isInteger(day) || day < 1 || day > 31) {
        return { first: '', valid: false };
    }
    const base = form.date > today ? form.date : today;
    const candidate = occurrence(base, day);
    const first = candidate > form.date && candidate >= today
        ? candidate : occurrence(base, day, 1);
    return { first, valid: /^[2-9]\d{3}-\d{2}-\d{2}$/.test(first) };
}

export function linkedSchedules(expense, rules) {
    const parent = expense.occurrence?.split('/')[0];
    return rules.filter(rule => rule._id === parent || rule._id === expense._id);
}

export function deletionPath(expense, stopRule) {
    const path = '/expenses/' + expense._id;
    return stopRule ? path + '?stopRule=' + encodeURIComponent(stopRule) : path;
}
