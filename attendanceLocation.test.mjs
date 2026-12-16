/* Temporarily disabled: attendance geolocation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getAttendanceLocation } from './lib/attendanceLocation.mjs';

function mockLocation(t, getCurrentPosition) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true, value: { geolocation: { getCurrentPosition } },
    });
    t.after(() => {
        if (previous) Object.defineProperty(globalThis, 'navigator', previous);
        else delete globalThis.navigator;
    });
}

test('retries coarse and invalid readings with fresh high-accuracy samples and one deadline', async t => {
    const readings = [200, NaN, 35, 12];
    const options = [];
    mockLocation(t, (success, _, settings) => {
        options.push(settings);
        success({ coords: { latitude: 30, longitude: 31, accuracy: readings.shift() } });
    });
    const result = getAttendanceLocation(25);
    for (let i = 0; i < 3; i++) t.mock.timers.tick(1000);
    assert.deepEqual(await result, { latitude: 30, longitude: 31 });
    assert.deepEqual(options.map(o => o.timeout), [10000, 9000, 8000, 7000]);
    assert.ok(options.every(o => o.enableHighAccuracy && o.maximumAge === 0));
});

test('persistent poor accuracy fails closed within ten seconds', async t => {
    let samples = 0;
    mockLocation(t, success => {
        samples++;
        success({ coords: { latitude: 30, longitude: 31, accuracy: 80 } });
    });
    const result = getAttendanceLocation(100);
    for (let i = 0; i < 10; i++) t.mock.timers.tick(1000);
    await assert.rejects(result, /±80 m.*±50 m/);
    t.mock.timers.tick(20000);
    assert.equal(samples, 10);
});

test('permission denial stops immediately', async t => {
    mockLocation(t, (_, fail) => fail({ code: 1 }));
    await assert.rejects(getAttendanceLocation(100), /Allow location/);
});

test('no browser response still times out', async t => {
    mockLocation(t, () => {});
    const result = getAttendanceLocation(100);
    t.mock.timers.tick(10000);
    await assert.rejects(result, /timed out/);
});
*/
