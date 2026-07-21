const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'database.sqlite');
let dbInstance;

async function initDB() {
    const SQL = await initSqlJs();
    if (fs.existsSync(dbPath)) {
        const filebuffer = fs.readFileSync(dbPath);
        dbInstance = new SQL.Database(filebuffer);
    } else {
        dbInstance = new SQL.Database();
    }
}

function saveDB() {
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
        if (upperSql.includes('INSERT') || upperSql.includes('UPDATE') || upperSql.includes('DELETE') || upperSql.includes('CREATE')) {
            saveDB();
        }
        
        return result;
    }
};

async function setup() {
    await initDB();

    await db.execute(`
        CREATE TABLE IF NOT EXISTS customers (
            phone TEXT PRIMARY KEY,
            name TEXT,
            last_known_address TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);
    
    await db.execute(`
        CREATE TABLE IF NOT EXISTS bills (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_number TEXT UNIQUE,
            customer_phone TEXT,
            customer_name_snapshot TEXT,
            address_snapshot TEXT,
            items TEXT,
            subtotal REAL,
            total_rent REAL,
            grand_total REAL,
            date DATETIME DEFAULT CURRENT_TIMESTAMP,
            payment_status TEXT DEFAULT 'unpaid'
        );
    `);
    
    await db.execute(`
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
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
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date DATETIME,
            category TEXT,
            amount REAL,
            note TEXT
        );
    `);
    
    // Migration: add amount_paid
    try {
        await db.execute('ALTER TABLE bills ADD COLUMN amount_paid REAL DEFAULT 0');
        // Backfill existing
        await db.execute('UPDATE bills SET amount_paid = grand_total WHERE payment_status = "paid"');
        console.log('Migration: added amount_paid to bills');
    } catch (e) {
        // Ignore if column already exists
    }
    
    // Seed products
    const res = await db.execute('SELECT COUNT(*) as count FROM products');
    const count = Number(res.rows[0][0]); // res.rows[0] is array of values
    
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

// Map rows to objects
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
