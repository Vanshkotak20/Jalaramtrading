const fs = require('fs');
const path = require('path');
require('dotenv').config();

const isPg = process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres');

let dbInstance;
let pgPool;

async function initDB() {
    if (isPg) {
        const { Pool } = require('pg');
        pgPool = new Pool({
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: false }
        });
        console.log("Connected to PostgreSQL Database");
    } else {
        const initSqlJs = require('sql.js');
        const dbPath = path.join(__dirname, 'database.sqlite');
        const SQL = await initSqlJs();
        if (fs.existsSync(dbPath)) {
            const filebuffer = fs.readFileSync(dbPath);
            dbInstance = new SQL.Database(filebuffer);
        } else {
            dbInstance = new SQL.Database();
        }
        console.log("Connected to Local SQLite Database");
    }
}

function saveDB() {
    if (isPg) return; // Postgres saves automatically
    const dbPath = path.join(__dirname, 'database.sqlite');
    const data = dbInstance.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
}

const db = {
    execute: async (query) => {
        let sql, args;
        if (typeof query === 'string') {
            sql = query;
            args = [];
        } else {
            sql = query.sql;
            args = query.args || [];
        }

        if (isPg) {
            let i = 1;
            let pgSql = sql.replace(/\?/g, () => `$${i++}`);
            const res = await pgPool.query(pgSql, args);
            if (res.fields && res.rows) {
                const columns = res.fields.map(f => f.name);
                const rows = res.rows.map(r => columns.map(c => r[c]));
                return { columns, rows };
            }
            return { columns: [], rows: [] };
        } else {
            const stmt = dbInstance.prepare(sql);
            const result = { rows: [], columns: [] };
            
            try {
                if (args.length > 0) stmt.bind(args);
                if (stmt.step()) {
                    result.columns = stmt.getColumnNames();
                    result.rows.push(stmt.get());
                    while (stmt.step()) {
                        result.rows.push(stmt.get());
                    }
                }
            } catch (e) {
                stmt.free();
                throw e;
            }
            stmt.free();

            const upperSql = sql.toUpperCase();
            if (upperSql.includes('INSERT') || upperSql.includes('UPDATE') || upperSql.includes('DELETE') || upperSql.includes('CREATE') || upperSql.includes('ALTER')) {
                saveDB();
            }
            
            return result;
        }
    }
};

async function setup() {
    await initDB();

    const idType = isPg ? "SERIAL PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT";
    const dateType = isPg ? "TIMESTAMP DEFAULT CURRENT_TIMESTAMP" : "DATETIME DEFAULT CURRENT_TIMESTAMP";

    await db.execute(`
        CREATE TABLE IF NOT EXISTS customers (
            phone TEXT PRIMARY KEY,
            name TEXT,
            last_known_address TEXT,
            created_at ${dateType}
        );
    `);
    
    await db.execute(`
        CREATE TABLE IF NOT EXISTS bills (
            id ${idType},
            bill_number TEXT UNIQUE,
            customer_phone TEXT,
            customer_name_snapshot TEXT,
            address_snapshot TEXT,
            items TEXT,
            subtotal REAL,
            total_rent REAL,
            grand_total REAL,
            date ${dateType},
            payment_status TEXT DEFAULT 'unpaid',
            amount_paid REAL DEFAULT 0
        );
    `);
    
    await db.execute(`
        CREATE TABLE IF NOT EXISTS products (
            id ${idType},
            name TEXT,
            selling_price REAL,
            cost_price REAL DEFAULT 0,
            unit TEXT,
            has_variants INTEGER DEFAULT 0,
            variants TEXT
        );
    `);
    
    await db.execute(`
        CREATE TABLE IF NOT EXISTS expenses (
            id ${idType},
            date ${dateType},
            category TEXT,
            amount REAL,
            note TEXT
        );
    `);

    await db.execute(`
        CREATE TABLE IF NOT EXISTS payments (
            id ${idType},
            customer_phone TEXT,
            bill_id INTEGER,
            amount REAL,
            payment_method TEXT DEFAULT 'Cash',
            note TEXT,
            created_at ${dateType}
        );
    `);
    
    if (!isPg) {
        try {
            await db.execute('ALTER TABLE bills ADD COLUMN amount_paid REAL DEFAULT 0');
            await db.execute("UPDATE bills SET amount_paid = grand_total WHERE payment_status = 'paid'");
        } catch (e) {}
    }

    try {
        const bRes = await db.execute("SELECT id, customer_phone, amount_paid, date, bill_number FROM bills WHERE amount_paid > 0");
        if (bRes.rows && bRes.rows.length > 0) {
            for (let row of bRes.rows) {
                const bId = row[0];
                const bPhone = row[1];
                const bPaid = Number(row[2] || 0);
                const bDate = row[3];
                const bNum = row[4];
                if (bPaid > 0 && bPhone) {
                    const pCheck = await db.execute({
                        sql: "SELECT id FROM payments WHERE bill_id = ?",
                        args: [bId]
                    });
                    if (!pCheck.rows || pCheck.rows.length === 0) {
                        await db.execute({
                            sql: "INSERT INTO payments (customer_phone, bill_id, amount, payment_method, note, created_at) VALUES (?, ?, ?, 'Cash', ?, ?)",
                            args: [bPhone, bId, bPaid, `Payment for Bill #${bNum}`, bDate]
                        });
                    }
                }
            }
        }
    } catch (e) {
        console.error("Backfill payments error:", e);
    }
    
    const res = await db.execute('SELECT COUNT(*) as count FROM products');
    const count = Number(res.rows[0] ? res.rows[0][0] : 0);
    
    if (count === 0) {
        await db.execute({
            sql: 'INSERT INTO products (name, selling_price, cost_price, unit, has_variants, variants) VALUES (?, ?, ?, ?, ?, ?)',
            args: ['Bricks', 8, 6, 'unit', 0, null]
        });
        await db.execute({
            sql: 'INSERT INTO products (name, selling_price, cost_price, unit, has_variants, variants) VALUES (?, ?, ?, ?, ?, ?)',
            args: ['Sand', 0, 0, 'load', 1, JSON.stringify([
                { label: 'Single Lari', price: 350, rent: 100 },
                { label: 'Double Lari', price: 700, rent: 150 },
                { label: 'Full Tempo', price: 1050, rent: 0 },
                { label: 'Single Tractor', price: 1700, rent: 0 },
                { label: 'Double Tractor', price: 3300, rent: 0 }
            ])]
        });
        await db.execute({
            sql: 'INSERT INTO products (name, selling_price, cost_price, unit, has_variants, variants) VALUES (?, ?, ?, ?, ?, ?)',
            args: ['Kapchi (Gravel)', 0, 0, 'load', 1, JSON.stringify([
                { label: 'Single Lari', price: 450, rent: 100 },
                { label: 'Double Lari', price: 900, rent: 150 },
                { label: 'Full Tempo', price: 1500, rent: 0 },
                { label: 'Single Tractor', price: 2400, rent: 0 },
                { label: 'Double Tractor', price: 4800, rent: 0 }
            ])]
        });
        await db.execute({
            sql: 'INSERT INTO products (name, selling_price, cost_price, unit, has_variants, variants) VALUES (?, ?, ?, ?, ?, ?)',
            args: ['Ultratech Cement', 370, 300, 'bag', 0, null]
        });
        await db.execute({
            sql: 'INSERT INTO products (name, selling_price, cost_price, unit, has_variants, variants) VALUES (?, ?, ?, ?, ?, ?)',
            args: ['Wonder Cement', 370, 300, 'bag', 0, null]
        });
        console.log('Database seeded.');
    }
}

function mapRows(res) {
    if (!res.rows || res.rows.length === 0) return [];
    return res.rows.map(row => {
        const obj = {};
        res.columns.forEach((col, i) => obj[col] = row[i]);
        return obj;
    });
}

function mapRow(res) {
    const rows = mapRows(res);
    return rows.length > 0 ? rows[0] : null;
}

module.exports = { db, setup, mapRows, mapRow };
