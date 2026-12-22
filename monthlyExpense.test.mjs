import test from 'node:test';
import assert from 'node:assert/strict';
import { deletionPath, linkedSchedules, cairoDate, firstRecurrence, formatFirstDate } from './lib/monthlyExpense.mjs';

test('Cairo dates include summer time and late evening source timestamps', () => {
    assert.equal(cairoDate('2026-06-30T21:00:00Z'), '2026-07-01');
    assert.equal(cairoDate('2026-12-31T21:59:59Z'), '2026-12-31');
    const date = cairoDate('2026-12-31T22:00:00Z');
    assert.equal(firstRecurrence({ date }, '2027-01-01').first, '2027-02-01');
});

test('today is allowed only for older expenses, including across year boundaries', () => {
    const today = '2026-12-22';
    assert.equal(firstRecurrence({ date: '2024-05-01', day: '22' }, today).first, today);
    assert.equal(firstRecurrence({ date: today, day: 22 }, today).first, '2027-01-22');
    assert.equal(firstRecurrence({ date: today, day: 23 }, today).first, '2026-12-23');
    assert.equal(firstRecurrence({ date: '2027-04-18', day: 3 }, today).first, '2027-05-03');
    assert.equal(formatFirstDate(firstRecurrence({ date: today }, today).first), 'January 1, 2027');
});

test('day 31 clamps to month end and returns to 31 in March', () => {
    for (const [date, expected] of [
        ['2027-01-31', '2027-02-28'], ['2028-01-31', '2028-02-29'],
        ['2028-02-29', '2028-03-31'], ['2028-04-01', '2028-04-30'],
    ]) {
        assert.equal(firstRecurrence({ date, day: 31 }, date).first, expected);
    }
});

test('the first date is always calculated from the source date and monthly day', () => {
    const form = { date: '2026-12-01', day: 31, first: '2028-02-29' };
    const check = changes => firstRecurrence({ ...form, ...changes }, '2027-01-01');
    assert.deepEqual(check({ title: 'Rent' }), { first: '2027-01-31', valid: true });
    assert.equal(check({ day: '15' }).first, '2027-01-15');
    assert.equal(check({ date: '2027-01-31' }).first, '2027-02-28');
    assert.equal(check({ date: '' }).valid, false);
    for (const day of ['', 0, 32, 1.5]) assert.equal(check({ day }).valid, false);
});

test('deletion distinguishes ordinary, original, generated and dual-linked expenses', () => {
    const source = { _id: 'a', paused: true };
    const generated = { _id: 'b', occurrence: 'a/2027-01' };
    const own = { _id: 'b' };
    assert.deepEqual(linkedSchedules(source, [source]), [source]);
    assert.deepEqual(linkedSchedules(generated, []), []);
    assert.deepEqual(linkedSchedules(generated, [source]), [source]);
    assert.deepEqual(linkedSchedules(generated, [source, own]), [source, own]);
    assert.equal(deletionPath(generated), '/expenses/b');
    assert.equal(deletionPath(generated, source._id), '/expenses/b?stopRule=a');
});
