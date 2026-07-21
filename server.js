require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const { db, setup } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// Setup Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Session config
app.use(session({
    secret: process.env.SESSION_SECRET || 'fallback-secret-key-1234',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false } // Set to true if using HTTPS
}));

// Check auth status for frontend
app.get('/api/status', (req, res) => {
    res.json({ isAdmin: !!(req.session && req.session.admin) });
});

// Setup Routes
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const adminApiRoutes = require('./routes/adminApi');

app.use('/admin', authRoutes);
app.use('/admin', adminRoutes);
app.use('/admin/api', adminApiRoutes);

// Start server
app.listen(PORT, async () => {
    console.log(`Server is running on http://localhost:${PORT}`);
    try {
        await setup();
    } catch (err) {
        console.error('Failed to setup database:', err);
    }
});
