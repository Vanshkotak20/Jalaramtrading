const express = require('express');
const router = express.Router();
const requireAuth = require('../middleware/requireAuth');
const { db, mapRow } = require('../db');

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
        const searchTerm = `%${query}%`;
        const result = await db.execute({
            sql: 'SELECT phone, name FROM customers WHERE phone LIKE ? OR name LIKE ? LIMIT 10',
            args: [searchTerm, searchTerm]
        });
        
        // Let me just send the raw rows or use mapRows.
        // I need to make sure mapRows is imported in adminApi.js.
        res.json({ customers: result.rows ? result.rows.map(r => {
            const obj = {};
            result.columns.forEach((c, i) => obj[c] = r[i]);
            return obj;
        }) : [] });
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
        
        res.json({ customer, bills });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
