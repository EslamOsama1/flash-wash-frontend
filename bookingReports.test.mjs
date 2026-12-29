import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import write from 'write-excel-file/browser';
import { customerKey, bookingUrl } from './lib/booking.mjs';
import { reportSheets } from './lib/reportSheets.mjs';
import { createOnce, pendingKey } from './lib/checkout.mjs';

test('original QR URL, stable branch links and isolated storage keys', async () => {
    const origin = 'https://example.invalid';
    assert.equal(bookingUrl(origin, { isMain: true }), origin + '/');
    const url = bookingUrl(origin, { slug: 'east', name: 'Renamed' });
    assert.equal(url, origin + '/b/east');
    const png = await QRCode.toBuffer(url, { width: 1024, margin: 4, errorCorrectionLevel: 'M' });
    assert.equal(png.readUInt32BE(16), 1024);
    for (const key of ['customerData', 'activeOrderId', 'activeOrderCancellation', pendingKey]) {
        assert.equal(customerKey(key, '/'), key);
        assert.notEqual(customerKey(key, '/b/east'), customerKey(key, '/b/west'));
        assert.notEqual(customerKey(key, '/b/east'), key);
    }
});

test('definitive active-order and closed-branch refusals clear the pending checkout', async () => {
    for (const code of ['ACTIVE_ORDER', 'BRANCH_CLOSED']) {
        const store = new Map([[pendingKey, { phone: '123' }]]);
        const storage = { get: key => store.get(key), remove: key => store.delete(key) };
        await assert.rejects(createOnce(storage, async () => {
            throw Object.assign(new Error('blocked'), { status: 409, data: { code } });
        }));
        assert.equal(store.has(pendingKey), false);
    }
});

for (const kind of ['financial', 'quality']) {
    test(kind + ' Excel generation for branch, combined and comparison reports', async () => {
        for (const scope of ['branch', 'all', 'compare']) {
            const data = { scope, period: 'all', branchName: 'Main', totalRevenue: 110, netProfit: 73,
                ratingDistribution: [{ rating: 5, count: 2 }], workerQuality: [], profitByDay: [],
                revenueByPackage: [{ packageName: 'Wash', profit: 73 }], revenueByAddOn: [], expensesByCategory: [] };
            if (scope === 'compare') data.comparison = [{ name: 'Main', netProfit: 73, averageRating: 5, ratedOrders: 2 }];
            const sheets = reportSheets(data, kind);
            assert.equal(sheets.some(s => s.sheet === 'Branch comparison'), scope === 'compare');
            const output = await write(sheets, { worker: false }).toArrayBuffer();
            assert.equal(Buffer.from(output).subarray(0, 2).toString(), 'PK');
        }
    });
}
