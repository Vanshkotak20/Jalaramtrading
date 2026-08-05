const express = require('express');
const router = express.Router();
const requireAuth = require('../middleware/requireAuth');
const { db, mapRows, mapRow } = require('../db');

// Apply middleware to all routes in this file
router.use(requireAuth);

router.get('/', (req, res) => {
    res.redirect('/admin/dashboard');
});

router.get('/dashboard', async (req, res) => {
    const period = req.query.period || 'monthly';
    let dateFilter = new Date();
    
    if (period === 'daily') {
        dateFilter.setHours(0, 0, 0, 0);
    } else if (period === 'weekly') {
        dateFilter.setDate(dateFilter.getDate() - 7);
    } else { // monthly
        dateFilter.setMonth(dateFilter.getMonth() - 1);
    }

    const dateStr = dateFilter.toISOString();

    try {
        const billsRes = await db.execute({
            sql: 'SELECT * FROM bills WHERE date >= ?',
            args: [dateStr]
        });
        const bills = mapRows(billsRes);

        const expRes = await db.execute({
            sql: 'SELECT * FROM expenses WHERE date >= ?',
            args: [dateStr]
        });
        const expenses = mapRows(expRes);

        let revenue = 0;
        let cogs = 0;
        
        bills.forEach(bill => {
            revenue += Number(bill.grand_total);
            const items = JSON.parse(bill.items || '[]');
            items.forEach(item => {
                if (item.cost_price) {
                    cogs += (Number(item.cost_price) * Number(item.quantity));
                }
            });
        });

        let totalExpenses = 0;
        expenses.forEach(exp => totalExpenses += Number(exp.amount));

        const profit = revenue - cogs - totalExpenses;

        // Calculate top unpaid customers
        const allUnpaidBillsRes = await db.execute("SELECT customer_phone, customer_name_snapshot, grand_total, amount_paid FROM bills WHERE payment_status != 'paid'");
        const allUnpaidBills = mapRows(allUnpaidBillsRes);
        
        const dueByCustomer = {};
        allUnpaidBills.forEach(b => {
            const due = Number(b.grand_total) - Number(b.amount_paid || 0);
            if (due > 0) {
                if (!dueByCustomer[b.customer_phone]) {
                    dueByCustomer[b.customer_phone] = {
                        phone: b.customer_phone,
                        name: b.customer_name_snapshot,
                        total_due: 0
                    };
                }
                dueByCustomer[b.customer_phone].total_due += due;
            }
        });
        
        const topUnpaidCustomers = Object.values(dueByCustomer)
            .sort((a, b) => b.total_due - a.total_due)
            .slice(0, 5);

        res.render('admin/dashboard', {
            period,
            revenue,
            cogs,
            totalExpenses,
            profit,
            topUnpaidCustomers
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading dashboard');
    }
});

// --- Clean Dashboard ---
router.post('/dashboard/clean', async (req, res) => {
    try {
        await db.execute('DELETE FROM bills');
        await db.execute('DELETE FROM expenses');
        res.redirect('/admin/dashboard');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error cleaning dashboard');
    }
});

// --- Settings Redirect ---
router.get('/settings', (req, res) => {
    res.redirect('/admin/products');
});

// --- Products & Settings ---
router.get('/products', async (req, res) => {
    try {
        const result = await db.execute('SELECT * FROM products');
        const products = mapRows(result);
        res.render('admin/products', { products });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading products');
    }
});

router.post('/products/update/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { name, selling_price, cost_price, unit, variants } = req.body;
        
        let variantsJson = null;
        if (variants) {
            try {
                variantsJson = typeof variants === 'string' ? variants : JSON.stringify(variants);
            } catch (e) {
                variantsJson = null;
            }
        }

        await db.execute({
            sql: 'UPDATE products SET name = ?, selling_price = ?, cost_price = ?, unit = ?, variants = ? WHERE id = ?',
            args: [
                name,
                parseFloat(selling_price || 0),
                parseFloat(cost_price || 0),
                unit || 'unit',
                variantsJson,
                id
            ]
        });
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error updating product');
    }
});

router.post('/products/add', async (req, res) => {
    try {
        const { name, selling_price, cost_price, unit, has_variants, variants } = req.body;
        let variantsJson = null;
        let hasVariantsFlag = has_variants === '1' || has_variants === 1 ? 1 : 0;
        
        if (hasVariantsFlag && variants) {
            try {
                variantsJson = typeof variants === 'string' ? variants : JSON.stringify(variants);
            } catch (e) {
                variantsJson = null;
            }
        }

        await db.execute({
            sql: 'INSERT INTO products (name, selling_price, cost_price, unit, has_variants, variants) VALUES (?, ?, ?, ?, ?, ?)',
            args: [
                name,
                parseFloat(selling_price || 0),
                parseFloat(cost_price || 0),
                unit || 'unit',
                hasVariantsFlag,
                variantsJson
            ]
        });
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error adding product');
    }
});

router.post('/products/delete/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        await db.execute({
            sql: 'DELETE FROM products WHERE id = ?',
            args: [id]
        });
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error deleting product');
    }
});

// --- Expenses ---
router.get('/expenses', async (req, res) => {
    try {
        const result = await db.execute('SELECT * FROM expenses ORDER BY date DESC');
        const expenses = mapRows(result);
        res.render('admin/expenses', { expenses });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading expenses');
    }
});

router.post('/expenses', async (req, res) => {
    try {
        const { date, category, amount, note } = req.body;
        await db.execute({
            sql: 'INSERT INTO expenses (date, category, amount, note) VALUES (?, ?, ?, ?)',
            args: [new Date(date).toISOString(), category, parseFloat(amount), note || null]
        });
        res.redirect('/admin/expenses');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error adding expense');
    }
});

router.post('/expenses/delete/:id', async (req, res) => {
    try {
        await db.execute({
            sql: 'DELETE FROM expenses WHERE id = ?',
            args: [parseInt(req.params.id)]
        });
        res.redirect('/admin/expenses');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error deleting expense');
    }
});

// --- Customers ---
router.get('/customers', async (req, res) => {
    try {
        const result = await db.execute('SELECT * FROM customers ORDER BY created_at DESC');
        const customers = mapRows(result);
        
        // Fetch bills count for each customer
        for (let c of customers) {
            const bRes = await db.execute({
                sql: 'SELECT COUNT(*) as count FROM bills WHERE customer_phone = ?',
                args: [c.phone]
            });
            const bResRow = mapRow(bRes);
            c.bills = { length: Number(bResRow ? bResRow.count : 0) };
        }

        res.render('admin/customers', { customers });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading customers');
    }
});

router.post('/customers/edit/:phone', async (req, res) => {
    try {
        const { name } = req.body;
        await db.execute({
            sql: 'UPDATE customers SET name = ? WHERE phone = ?',
            args: [name, req.params.phone]
        });
        res.redirect('/admin/customers');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error updating customer');
    }
});

router.post('/customers/delete/:phone', async (req, res) => {
    try {
        await db.execute({
            sql: 'DELETE FROM customers WHERE phone = ?',
            args: [req.params.phone]
        });
        res.redirect('/admin/customers');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error deleting customer');
    }
});

router.get('/customers/:phone/statement', async (req, res) => {
    try {
        const phone = req.params.phone;
        const cRes = await db.execute({
            sql: 'SELECT * FROM customers WHERE phone = ?',
            args: [phone]
        });
        const customer = mapRow(cRes);
        if (!customer) return res.status(404).send('Customer not found');

        const bRes = await db.execute({
            sql: `SELECT * FROM bills WHERE customer_phone = ? ORDER BY date DESC`,
            args: [phone]
        });
        const bills = mapRows(bRes);

        let totalGrand = 0;
        let totalPaid = 0;
        let totalDue = 0;

        bills.forEach(b => {
            b.parsedItems = JSON.parse(b.items || '[]');
            b.due = Number(b.grand_total) - Number(b.amount_paid || 0);
            totalGrand += Number(b.grand_total);
            totalPaid += Number(b.amount_paid || 0);
            if (b.due > 0) totalDue += b.due;
        });

        const unpaidBills = bills.filter(b => b.due > 0);

        res.render('admin/statement', {
            customer,
            bills,
            unpaidBills,
            totalGrand,
            totalPaid,
            totalDue
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error generating statement');
    }
});

// --- Ledgers ---
router.get('/ledgers', async (req, res) => {
    try {
        const recentBillsRes = await db.execute('SELECT * FROM bills ORDER BY date DESC LIMIT 15');
        const recentBills = mapRows(recentBillsRes);
        recentBills.forEach(b => {
            b.due = Number(b.grand_total) - Number(b.amount_paid || 0);
            try {
                b.parsedItems = JSON.parse(b.items || '[]');
            } catch(e) {
                b.parsedItems = [];
            }
        });

        const unpaidBillsRes = await db.execute("SELECT customer_phone, customer_name_snapshot, grand_total, amount_paid FROM bills WHERE payment_status != 'paid'");
        const unpaidBills = mapRows(unpaidBillsRes);
        
        const dueByCustomer = {};
        unpaidBills.forEach(b => {
            const due = Number(b.grand_total) - Number(b.amount_paid || 0);
            if (due > 0 && b.customer_phone) {
                if (!dueByCustomer[b.customer_phone]) {
                    dueByCustomer[b.customer_phone] = {
                        phone: b.customer_phone,
                        name: b.customer_name_snapshot,
                        total_due: 0,
                        unpaid_count: 0
                    };
                }
                dueByCustomer[b.customer_phone].total_due += due;
                dueByCustomer[b.customer_phone].unpaid_count++;
            }
        });
        
        const topUnpaidCustomers = Object.values(dueByCustomer)
            .sort((a, b) => b.total_due - a.total_due)
            .slice(0, 5);

        res.render('admin/ledgers', {
            recentBills,
            topUnpaidCustomers
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading ledgers');
    }
});

router.post('/bills/:id/pay', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const amountEntered = parseFloat(req.body.amount);
        if (isNaN(amountEntered) || amountEntered <= 0) {
            return res.status(400).json({ error: 'Invalid payment amount' });
        }

        const bRes = await db.execute({
            sql: 'SELECT * FROM bills WHERE id = ?',
            args: [id]
        });
        
        const targetBill = mapRow(bRes);
        if (!targetBill) return res.status(404).json({ error: 'Bill not found' });
        
        const customerPhone = targetBill.customer_phone;
        let remainingPayment = amountEntered;

        // 1. Pay target bill up to its balance due
        const targetDue = Number(targetBill.grand_total) - Number(targetBill.amount_paid || 0);
        let payToTarget = 0;
        
        if (targetDue > 0) {
            payToTarget = Math.min(remainingPayment, targetDue);
            const newPaid = Number(targetBill.amount_paid || 0) + payToTarget;
            const newStatus = newPaid >= Number(targetBill.grand_total) ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
            
            await db.execute({
                sql: 'UPDATE bills SET amount_paid = ?, payment_status = ? WHERE id = ?',
                args: [newPaid, newStatus, id]
            });

            remainingPayment -= payToTarget;
        }

        // 2. Spillover excess payment to customer's other unpaid/partial bills (oldest first)
        let spilloverApplied = 0;
        let spilloverBillsCount = 0;

        if (remainingPayment > 0 && customerPhone) {
            const unpaidRes = await db.execute({
                sql: `SELECT * FROM bills WHERE customer_phone = ? AND id != ? AND payment_status != 'paid' ORDER BY date ASC, id ASC`,
                args: [customerPhone, id]
            });
            const unpaidBills = mapRows(unpaidRes);

            for (let b of unpaidBills) {
                if (remainingPayment <= 0) break;
                const billDue = Number(b.grand_total) - Number(b.amount_paid || 0);
                if (billDue <= 0) continue;

                const payThis = Math.min(remainingPayment, billDue);
                const newPaid = Number(b.amount_paid || 0) + payThis;
                const newStatus = newPaid >= Number(b.grand_total) ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');

                await db.execute({
                    sql: 'UPDATE bills SET amount_paid = ?, payment_status = ? WHERE id = ?',
                    args: [newPaid, newStatus, b.id]
                });

                remainingPayment -= payThis;
                spilloverApplied += payThis;
                spilloverBillsCount++;
            }
        }

        res.json({
            success: true,
            amountEntered,
            payToTarget,
            spilloverApplied,
            spilloverBillsCount,
            excessRemaining: remainingPayment > 0 ? remainingPayment : 0
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to record payment' });
    }
});

router.post('/customers/:phone/pay', async (req, res) => {
    try {
        const phone = req.params.phone;
        const amountEntered = parseFloat(req.body.amount);
        if (isNaN(amountEntered) || amountEntered <= 0) {
            return res.status(400).json({ error: 'Invalid payment amount' });
        }

        const unpaidRes = await db.execute({
            sql: `SELECT * FROM bills WHERE customer_phone = ? AND payment_status != 'paid' ORDER BY date ASC, id ASC`,
            args: [phone]
        });
        const unpaidBills = mapRows(unpaidRes);

        let remainingPayment = amountEntered;
        let billsPaidCount = 0;

        for (let b of unpaidBills) {
            if (remainingPayment <= 0) break;
            const billDue = Number(b.grand_total) - Number(b.amount_paid || 0);
            if (billDue <= 0) continue;

            const payThis = Math.min(remainingPayment, billDue);
            const newPaid = Number(b.amount_paid || 0) + payThis;
            const newStatus = newPaid >= Number(b.grand_total) ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');

            await db.execute({
                sql: 'UPDATE bills SET amount_paid = ?, payment_status = ? WHERE id = ?',
                args: [newPaid, newStatus, b.id]
            });

            remainingPayment -= payThis;
            billsPaidCount++;
        }

        res.json({
            success: true,
            amountEntered,
            applied: amountEntered - remainingPayment,
            excessRemaining: remainingPayment > 0 ? remainingPayment : 0,
            billsPaidCount
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to record customer payment' });
    }
});

// --- Bills ---
router.get('/bills/new', async (req, res) => {
    try {
        const result = await db.execute('SELECT * FROM products');
        const products = mapRows(result);
        res.render('admin/bills/new', { products });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading bill creation');
    }
});

router.get('/bills/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const bRes = await db.execute({
            sql: 'SELECT * FROM bills WHERE id = ?',
            args: [id]
        });
        const bill = mapRow(bRes);
        if (!bill) {
            return res.status(404).send('Bill not found');
        }
        try {
            bill.parsedItems = JSON.parse(bill.items || '[]');
        } catch (e) {
            bill.parsedItems = [];
        }
        res.render('admin/bills/show', { bill });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading bill');
    }
});

router.post('/bills', async (req, res) => {
    try {
        const { phone, name, address, items, subtotal, total_rent, grand_total, payment_status, custom_date } = req.body;
        if (phone) {
            const cRes = await db.execute({ sql: 'SELECT * FROM customers WHERE phone = ?', args: [phone] });
            const customer = mapRow(cRes);
            if (!customer) {
                await db.execute({
                    sql: 'INSERT INTO customers (phone, name, last_known_address) VALUES (?, ?, ?)',
                    args: [phone, name || null, address || null]
                });
            } else {
                await db.execute({
                    sql: 'UPDATE customers SET last_known_address = ? WHERE phone = ?',
                    args: [address || null, phone]
                });
            }
        }

        // Generate a temporary unique bill number to avoid race conditions on concurrent inserts
        const tempBillNumber = `TEMP-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

        const isPaid = payment_status === 'paid';
        const amount_paid = isPaid ? parseFloat(grand_total) : 0;
        const billDate = custom_date ? new Date(custom_date).toISOString() : new Date().toISOString();

        const insertRes = await db.execute({
            sql: `INSERT INTO bills (
                bill_number, customer_phone, customer_name_snapshot, address_snapshot, 
                items, subtotal, total_rent, grand_total, payment_status, amount_paid, date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
            args: [
                tempBillNumber, phone || null, name || null, address || null,
                items, parseFloat(subtotal), parseFloat(total_rent), parseFloat(grand_total), payment_status || 'unpaid', amount_paid, billDate
            ]
        });

        const insertRow = mapRow(insertRes);
        const billId = Number(insertRow.id);

        // Update with the final sequential bill number using the reliable auto-incremented ID
        const finalBillNumber = `JJT-${String(billId).padStart(4, '0')}`;
        await db.execute({
            sql: 'UPDATE bills SET bill_number = ? WHERE id = ?',
            args: [finalBillNumber, billId]
        });

        res.json({ success: true, billId: billId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to save bill' });
    }
});

const XLSX = require('xlsx');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const uploadMem = multer({ storage: multer.memoryStorage() });

// --- Backup & Excel Center Routes ---
router.get('/backup', (req, res) => {
    let successMsg = null;
    let errorMsg = null;
    if (req.query.success) {
        successMsg = req.query.msg || 'Operation completed successfully!';
    }
    if (req.query.error) {
        errorMsg = req.query.msg || 'An error occurred during operation.';
    }
    res.render('admin/backup', { successMsg, errorMsg });
});

router.post('/backup/export-excel', async (req, res) => {
    try {
        const { period } = req.body;
        let dateFilter = null;
        const now = new Date();

        if (period === 'daily') {
            dateFilter = new Date();
            dateFilter.setHours(0, 0, 0, 0);
        } else if (period === 'weekly') {
            dateFilter = new Date();
            dateFilter.setDate(now.getDate() - 7);
        } else if (period === 'monthly') {
            dateFilter = new Date();
            dateFilter.setMonth(now.getMonth() - 1);
        } else if (period === 'yearly') {
            dateFilter = new Date(now.getFullYear(), 0, 1);
        }

        let billsSql = 'SELECT * FROM bills';
        let expensesSql = 'SELECT * FROM expenses';
        let args = [];

        if (dateFilter) {
            const dateStr = dateFilter.toISOString();
            billsSql += ' WHERE date >= ?';
            expensesSql += ' WHERE date >= ?';
            args = [dateStr];
        }

        billsSql += ' ORDER BY date DESC';
        expensesSql += ' ORDER BY date DESC';

        const billsRes = await db.execute({ sql: billsSql, args });
        const bills = mapRows(billsRes);

        const expRes = await db.execute({ sql: expensesSql, args });
        const expenses = mapRows(expRes);

        const custRes = await db.execute('SELECT * FROM customers ORDER BY name ASC');
        const customers = mapRows(custRes);

        // Format Bills Data for Excel
        const formattedBills = bills.map(b => {
            let itemsSummary = '';
            try {
                const parsed = JSON.parse(b.items || '[]');
                itemsSummary = parsed.map(i => `${i.name} (Qty: ${i.quantity}, Rate: ₹${i.price}, Rent: ₹${i.rent || 0})`).join(' | ');
            } catch(e) {}

            return {
                'Bill Number': b.bill_number,
                'Date': b.date ? new Date(b.date).toLocaleString('en-IN') : '',
                'Customer Phone': b.customer_phone || '',
                'Customer Name': b.customer_name_snapshot || '',
                'Delivery Address': b.address_snapshot || '',
                'Items Summary': itemsSummary,
                'Items JSON': b.items || '[]',
                'Subtotal (₹)': Number(b.subtotal || 0),
                'Total Rent (₹)': Number(b.total_rent || 0),
                'Grand Total (₹)': Number(b.grand_total || 0),
                'Payment Status': (b.payment_status || 'unpaid').toUpperCase(),
                'Amount Paid (₹)': Number(b.amount_paid || 0),
                'Amount Due (₹)': Number(b.grand_total || 0) - Number(b.amount_paid || 0)
            };
        });

        // Format Expenses Data for Excel
        const formattedExpenses = expenses.map(e => ({
            'ID': e.id,
            'Date': e.date ? new Date(e.date).toLocaleString('en-IN') : '',
            'Category': e.category || '',
            'Amount (₹)': Number(e.amount || 0),
            'Note': e.note || ''
        }));

        // Format Customers Data for Excel
        const formattedCustomers = customers.map(c => ({
            'Phone': c.phone,
            'Name': c.name || '',
            'Last Known Address': c.last_known_address || '',
            'Registered Date': c.created_at ? new Date(c.created_at).toLocaleString('en-IN') : ''
        }));

        const wb = XLSX.utils.book_new();

        const billsSheet = XLSX.utils.json_to_sheet(formattedBills.length > 0 ? formattedBills : [{ 'Info': 'No Bills Data' }]);
        XLSX.utils.book_append_sheet(wb, billsSheet, 'Bills & Sales');

        const expensesSheet = XLSX.utils.json_to_sheet(formattedExpenses.length > 0 ? formattedExpenses : [{ 'Info': 'No Expenses Data' }]);
        XLSX.utils.book_append_sheet(wb, expensesSheet, 'Expenses');

        const customersSheet = XLSX.utils.json_to_sheet(formattedCustomers.length > 0 ? formattedCustomers : [{ 'Info': 'No Customers Data' }]);
        XLSX.utils.book_append_sheet(wb, customersSheet, 'Customers');

        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

        const filename = `Jay_Jalaram_Trading_Data_${period}_${Date.now()}.xlsx`;

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(buf);

    } catch (err) {
        console.error('Excel Export Error:', err);
        res.redirect('/admin/backup?error=1&msg=' + encodeURIComponent('Failed to export Excel file.'));
    }
});

router.post('/backup/import-excel', uploadMem.single('excelFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.redirect('/admin/backup?error=1&msg=' + encodeURIComponent('Please upload a valid Excel file.'));
        }

        const importMode = req.body.importMode || 'merge';
        const wb = XLSX.read(req.file.buffer, { type: 'buffer' });

        if (importMode === 'replace') {
            await db.execute('DELETE FROM bills');
            await db.execute('DELETE FROM expenses');
            await db.execute('DELETE FROM customers');
        }

        let importedBills = 0;
        let importedExpenses = 0;
        let importedCustomers = 0;

        // Parse Bills & Sales sheet
        const billsSheetName = wb.SheetNames.find(s => s.toLowerCase().includes('bill') || s.toLowerCase().includes('sale')) || wb.SheetNames[0];
        if (billsSheetName && wb.Sheets[billsSheetName]) {
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[billsSheetName]);
            for (let r of rows) {
                const billNumber = r['Bill Number'] || r['bill_number'] || r['Bill No'];
                if (!billNumber || String(billNumber).startsWith('Info')) continue;

                const phone = r['Customer Phone'] || r['customer_phone'] || r['Phone'] || null;
                const name = r['Customer Name'] || r['customer_name_snapshot'] || r['Name'] || null;
                const address = r['Delivery Address'] || r['address_snapshot'] || r['Address'] || null;
                const items = r['Items JSON'] || r['items'] || '[]';
                const subtotal = parseFloat(r['Subtotal (₹)'] || r['subtotal'] || 0);
                const total_rent = parseFloat(r['Total Rent (₹)'] || r['total_rent'] || 0);
                const grand_total = parseFloat(r['Grand Total (₹)'] || r['grand_total'] || (subtotal + total_rent));
                const payment_status = String(r['Payment Status'] || r['payment_status'] || 'UNPAID').toLowerCase();
                const amount_paid = parseFloat(r['Amount Paid (₹)'] || r['amount_paid'] || 0);
                const rawDate = r['Date'] || r['date'];
                const date = rawDate ? new Date(rawDate).toISOString() : new Date().toISOString();

                // Save Customer
                if (phone) {
                    const existingCust = mapRow(await db.execute({ sql: 'SELECT * FROM customers WHERE phone = ?', args: [phone] }));
                    if (!existingCust) {
                        await db.execute({
                            sql: 'INSERT INTO customers (phone, name, last_known_address) VALUES (?, ?, ?)',
                            args: [phone, name, address]
                        });
                        importedCustomers++;
                    }
                }

                // Check existing bill
                const existingBill = mapRow(await db.execute({ sql: 'SELECT id FROM bills WHERE bill_number = ?', args: [billNumber] }));
                if (!existingBill) {
                    await db.execute({
                        sql: `INSERT INTO bills (
                            bill_number, customer_phone, customer_name_snapshot, address_snapshot,
                            items, subtotal, total_rent, grand_total, date, payment_status, amount_paid
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        args: [billNumber, phone, name, address, items, subtotal, total_rent, grand_total, date, payment_status, amount_paid]
                    });
                    importedBills++;
                } else if (importMode === 'merge') {
                    await db.execute({
                        sql: `UPDATE bills SET customer_phone = ?, customer_name_snapshot = ?, address_snapshot = ?, items = ?, subtotal = ?, total_rent = ?, grand_total = ?, payment_status = ?, amount_paid = ? WHERE bill_number = ?`,
                        args: [phone, name, address, items, subtotal, total_rent, grand_total, payment_status, amount_paid, billNumber]
                    });
                    importedBills++;
                }
            }
        }

        // Parse Expenses Sheet
        const expSheetName = wb.SheetNames.find(s => s.toLowerCase().includes('expense'));
        if (expSheetName && wb.Sheets[expSheetName]) {
            const expRows = XLSX.utils.sheet_to_json(wb.Sheets[expSheetName]);
            for (let e of expRows) {
                const category = e['Category'] || e['category'];
                const amount = parseFloat(e['Amount (₹)'] || e['amount'] || 0);
                if (!category && !amount) continue;

                const rawDate = e['Date'] || e['date'];
                const date = rawDate ? new Date(rawDate).toISOString() : new Date().toISOString();
                const note = e['Note'] || e['note'] || null;

                await db.execute({
                    sql: 'INSERT INTO expenses (date, category, amount, note) VALUES (?, ?, ?, ?)',
                    args: [date, category || 'General', amount, note]
                });
                importedExpenses++;
            }
        }

        const msg = `Excel import successful! Restored ${importedBills} Bills, ${importedExpenses} Expenses, and ${importedCustomers} Customers.`;
        res.redirect('/admin/backup?success=1&msg=' + encodeURIComponent(msg));

    } catch (err) {
        console.error('Excel Import Error:', err);
        res.redirect('/admin/backup?error=1&msg=' + encodeURIComponent('Failed to parse and import Excel file. Please ensure valid file format.'));
    }
});

router.get('/backup/download-db', (req, res) => {
    try {
        const dbPath = path.join(__dirname, '..', 'database.sqlite');
        if (fs.existsSync(dbPath)) {
            res.download(dbPath, `database_backup_${Date.now()}.sqlite`);
        } else {
            res.redirect('/admin/backup?error=1&msg=' + encodeURIComponent('Database file not found.'));
        }
    } catch (err) {
        console.error(err);
        res.redirect('/admin/backup?error=1&msg=' + encodeURIComponent('Failed to download database file.'));
    }
});

router.post('/backup/restore-db', uploadMem.single('dbFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.redirect('/admin/backup?error=1&msg=' + encodeURIComponent('Please upload a valid .sqlite database file.'));
        }

        const dbPath = path.join(__dirname, '..', 'database.sqlite');
        fs.writeFileSync(dbPath, req.file.buffer);

        const { setup } = require('../db');
        await setup();

        res.redirect('/admin/backup?success=1&msg=' + encodeURIComponent('Database snapshot restored successfully!'));
    } catch (err) {
        console.error(err);
        res.redirect('/admin/backup?error=1&msg=' + encodeURIComponent('Failed to restore database file.'));
    }
});

module.exports = router;
