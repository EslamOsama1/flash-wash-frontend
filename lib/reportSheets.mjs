export const comparisonColumns = {
    name: 'Branch', totalRevenue: 'Revenue (EGP)', totalExpenses: 'Expenses (EGP)',
    totalOrderCosts: 'Order costs (EGP)', netProfit: 'Net profit (EGP)', profitMargin: 'Margin (%)',
    completedOrders: 'Completed washes', ratedOrders: 'Ratings', averageRating: 'Rating / 5',
};

const financial = {
    totalRevenue: 'Revenue (EGP)', totalExpenses: 'Expenses (EGP)', totalPackageCosts: 'Package costs',
    totalAddOnCosts: 'Add-on costs', totalWorkerCommissions: 'Worker commissions',
    totalCafeCommissions: 'Cafe commissions', totalOrderCosts: 'Total order costs',
    netProfit: 'Net profit (EGP)', profitMargin: 'Margin (%)', completedOrders: 'Completed washes',
    paidOrders: 'Paid orders', averageOrderValue: 'Average order value', pendingPayments: 'Pending payments',
};
const quality = { ratedOrders: 'Ratings', averageRating: 'Average rating / 5', csiScore: 'CSI' };
const profit = { orders: 'Orders', revenue: 'Revenue', cost: 'Cost', profit: 'Profit' };

function sheet(name, fields, rows) {
    const data = [Object.values(fields).map(value => ({
        value, fontWeight: 'bold', backgroundColor: '#1E3A8A', textColor: '#FFFFFF',
    }))];
    for (const row of rows) {
        data.push(Object.keys(fields).map(key => {
            const value = row[key];
            if (value == null || (key === 'averageRating' && row.ratedOrders === 0)) return null;
            if (typeof value === 'number') return { value, format: '#,##0.00' };
            return { type: String, value: String(value) };
        }));
    }
    return { sheet: name, data, columns: Object.values(fields).map(title => ({ width: Math.max(23, title.length + 4) })) };
}

export function reportSheets(data, kind) {
    const money = kind === 'financial';
    const summary = { Branch: data.branchName, Period: data.period, From: data.from, To: data.to };
    for (const [key, title] of Object.entries(money ? financial : quality)) summary[title] = data[key];
    const sheets = [sheet('Summary', { title: 'Metric', value: 'Value' },
        Object.entries(summary).map(([title, value]) => ({ title, value })))];
    if (data.comparison) sheets.push(sheet('Branch comparison', comparisonColumns, data.comparison));
    if (money) {
        sheets.push(sheet('Daily', { date: 'Date', orders: 'Orders', revenue: 'Revenue',
            workerCommissions: 'Worker commissions', cafeCommissions: 'Cafe commissions',
            orderCosts: 'Order costs', generalExpenses: 'Expenses', profit: 'Profit' }, data.profitByDay),
        sheet('Packages', { packageName: 'Package', ...profit }, data.revenueByPackage),
        sheet('Add-ons', { addOnName: 'Add-on', ...profit }, data.revenueByAddOn),
        sheet('Expenses', { category: 'Category', count: 'Count', amount: 'Amount' }, data.expensesByCategory));
    } else {
        sheets.push(sheet('Ratings', { rating: 'Rating', count: 'Count' }, data.ratingDistribution),
            sheet('Workers', { name: 'Worker', orders: 'Ratings', averageRating: 'Average rating',
                positive: 'Positive', neutral: 'Neutral', negative: 'Negative' }, data.workerQuality));
    }
    return sheets;
}
