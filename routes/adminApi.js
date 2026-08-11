const express = require('express');
const router = express.Router();
const requireAuth = require('../middleware/requireAuth');
const { db, mapRow, mapRows } = require('../db');

router.use(requireAuth);

router.get('/customers/search', async (req, res) => {
    const { phone } = req.query;
    if (!phone) return res.json({ error: 'Phone number required' });

    try {
        const result = await db.execute({
            sql: 'SELECT * FROM customers WHERE phone = ?',
            args: [phone]
        });
        
        const customer = mapRow(result);
        
        if (customer) {
            res.json({ found: true, customer });
        } else {
            res.json({ found: false });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/customers/search_all', async (req, res) => {
    const { query } = req.query;
    if (!query) return res.json({ customers: [] });

    try {
        const result = await db.execute('SELECT phone, name, last_known_address FROM customers');
        const allCustomers = mapRows(result);
        
        const trimmed = query.trim().toLowerCase();
        if (!trimmed) return res.json({ customers: [] });

        const escapedChars = trimmed.split('').map(ch => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const subseqRegex = new RegExp(escapedChars.join('.*'), 'i');

        const scored = [];
        allCustomers.forEach(c => {
            const name = (c.name || '').trim();
            const phone = (c.phone || '').trim();
            const nameLower = name.toLowerCase();
            const phoneLower = phone.toLowerCase();
            const cleanPhone = phoneLower.replace(/\D/g, '');
            const cleanQuery = trimmed.replace(/\D/g, '');

            let score = 0;

            if (nameLower.startsWith(trimmed) || phoneLower.startsWith(trimmed)) {
                score += 100;
            } else if (nameLower.includes(trimmed) || phoneLower.includes(trimmed)) {
                score += 80;
            } else if (cleanQuery && cleanPhone.includes(cleanQuery)) {
                score += 70;
            } else if (subseqRegex.test(nameLower)) {
                score += 50;
            } else {
                const noVowelsName = nameLower.replace(/[aeiou\s]/g, '');
                const noVowelsQuery = trimmed.replace(/[aeiou\s]/g, '');
                if (noVowelsQuery && noVowelsName.includes(noVowelsQuery)) {
                    score += 40;
                }
            }

            if (score > 0) {
                scored.push({ customer: c, score });
            }
        });

        scored.sort((a, b) => b.score - a.score);
        const customers = scored.slice(0, 15).map(s => s.customer);

        res.json({ customers });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/ledgers/:phone', async (req, res) => {
    try {
        const { phone } = req.params;
        const cRes = await db.execute({
            sql: 'SELECT * FROM customers WHERE phone = ?',
            args: [phone]
        });
        
        // Manual mapRow to avoid dependency issues if mapRow isn't imported
        let customer = null;
        if (cRes.rows && cRes.rows.length > 0) {
            customer = {};
            cRes.columns.forEach((c, i) => customer[c] = cRes.rows[0][i]);
        }
        
        if (!customer) return res.status(404).json({ error: 'Customer not found' });

        const bRes = await db.execute({
            sql: 'SELECT * FROM bills WHERE customer_phone = ? ORDER BY date DESC',
            args: [phone]
        });
        
        let bills = [];
        if (bRes.rows) {
            bills = bRes.rows.map(r => {
                const obj = {};
                bRes.columns.forEach((c, i) => obj[c] = r[i]);
                return obj;
            });
        }
        
        const pRes = await db.execute({
            sql: 'SELECT * FROM payments WHERE customer_phone = ? ORDER BY created_at DESC, id DESC',
            args: [phone]
        });
        
        let payments = [];
        if (pRes.rows) {
            payments = pRes.rows.map(r => {
                const obj = {};
                pRes.columns.forEach((c, i) => obj[c] = r[i]);
                return obj;
            });
        }
        
        payments.sort((a, b) => new Date(b.created_at || b.date || 0) - new Date(a.created_at || a.date || 0));

        res.json({ customer, bills, payments });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/payments/delete/:id', async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return res.status(400).json({ error: 'Payment ID required' });

        if (String(id).startsWith('bill_')) {
            const billId = parseInt(id.replace('bill_', ''));
            if (!isNaN(billId)) {
                await db.execute({
                    sql: "UPDATE bills SET amount_paid = 0, payment_status = 'unpaid' WHERE id = ?",
                    args: [billId]
                });
                await db.execute({
                    sql: "DELETE FROM payments WHERE bill_id = ?",
                    args: [billId]
                });
            }
            return res.json({ success: true, message: 'Payment log deleted' });
        }

        const payId = parseInt(id);
        if (isNaN(payId)) return res.status(400).json({ error: 'Invalid payment ID' });

        const pRes = await db.execute({
            sql: 'SELECT * FROM payments WHERE id = ?',
            args: [payId]
        });
        const payment = mapRow(pRes);

        if (payment && payment.bill_id) {
            const bRes = await db.execute({
                sql: 'SELECT * FROM bills WHERE id = ?',
                args: [payment.bill_id]
            });
            const bill = mapRow(bRes);
            if (bill) {
                const newPaid = Math.max(0, Number(bill.amount_paid || 0) - Number(payment.amount || 0));
                const newStatus = newPaid >= Number(bill.grand_total) ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
                await db.execute({
                    sql: 'UPDATE bills SET amount_paid = ?, payment_status = ? WHERE id = ?',
                    args: [newPaid, newStatus, bill.id]
                });
            }
        }

        await db.execute({
            sql: 'DELETE FROM payments WHERE id = ?',
            args: [payId]
        });

        res.json({ success: true, message: 'Payment log deleted successfully' });
    } catch (err) {
        console.error("Delete payment log error:", err);
        res.status(500).json({ error: 'Failed to delete payment log' });
    }
});

module.exports = router;
