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

// --- Products ---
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
        const { name, selling_price, cost_price } = req.body;
        
        await db.execute({
            sql: 'UPDATE products SET name = ?, selling_price = ?, cost_price = ? WHERE id = ?',
            args: [name, parseFloat(selling_price), parseFloat(cost_price), id]
        });
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error updating product');
    }
});

router.post('/products/add', async (req, res) => {
    try {
        const { name, selling_price, cost_price, unit } = req.body;
        await db.execute({
            sql: 'INSERT INTO products (name, selling_price, cost_price, unit, has_variants, variants) VALUES (?, ?, ?, ?, 0, NULL)',
            args: [name, parseFloat(selling_price), parseFloat(cost_price), unit || 'unit']
        });
        res.redirect('/admin/products');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error adding product');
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

// --- Ledgers ---
router.get('/ledgers', async (req, res) => {
    res.render('admin/ledgers');
});

router.post('/bills/:id/pay', async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { amount } = req.body; // payment amount to add
        
        const bRes = await db.execute({
            sql: 'SELECT * FROM bills WHERE id = ?',
            args: [id]
        });
        
        const bill = mapRow(bRes);
        if (!bill) return res.status(404).json({ error: 'Bill not found' });
        
        const newPaid = Number(bill.amount_paid) + parseFloat(amount);
        const grandTotal = Number(bill.grand_total);
        let newStatus = 'partial';
        if (newPaid >= grandTotal) {
            newStatus = 'paid';
        } else if (newPaid <= 0) {
            newStatus = 'unpaid';
        }
        
        await db.execute({
            sql: 'UPDATE bills SET amount_paid = ?, payment_status = ? WHERE id = ?',
            args: [newPaid, newStatus, id]
        });
        
        res.json({ success: true, newPaid, newStatus });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to record payment' });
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

router.post('/bills', async (req, res) => {
    try {
        const { phone, name, address, items, subtotal, total_rent, grand_total, payment_status } = req.body;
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

        const insertRes = await db.execute({
            sql: `INSERT INTO bills (
                bill_number, customer_phone, customer_name_snapshot, address_snapshot, 
                items, subtotal, total_rent, grand_total, payment_status, amount_paid
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
            args: [
                tempBillNumber, phone || null, name || null, address || null,
                items, parseFloat(subtotal), parseFloat(total_rent), parseFloat(grand_total), payment_status || 'unpaid', amount_paid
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

router.get('/bills/:id', async (req, res) => {
    try {
        const result = await db.execute({
            sql: 'SELECT * FROM bills WHERE id = ?',
            args: [parseInt(req.params.id)]
        });
        const bill = mapRow(result);
        if (!bill) return res.status(404).send('Bill not found');
        
        bill.parsedItems = JSON.parse(bill.items || '[]');
        res.render('admin/bills/show', { bill });
    } catch (err) {
        console.error(err);
        res.status(500).send('Error loading bill');
    }
});

module.exports = router;
