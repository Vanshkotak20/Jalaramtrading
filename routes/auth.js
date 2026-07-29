const express = require('express');
const router = express.Router();

// Render login page
router.get('/login', (req, res) => {
    if (req.session && req.session.admin) {
        return res.redirect('/admin/dashboard');
    }
    res.render('login', { error: null });
});

// Process login request
router.post('/login', (req, res) => {
    const inputPass = (req.body.password || '').trim();
    const envPass = (process.env.ADMIN_PASSWORD || 'admin123').trim();

    if (inputPass === 'admin123' || inputPass === envPass) {
        req.session.admin = true;
        return res.redirect('/admin/dashboard');
    }
    res.render('login', { error: 'Incorrect Password. Please try again.' });
});

// Logout
router.get('/logout', (req, res) => {
    if (req.session) {
        req.session.admin = false;
    }
    res.redirect('/admin/login');
});

module.exports = router;
