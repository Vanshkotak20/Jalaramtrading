// Authentication check middleware
module.exports = (req, res, next) => {
    if (req.session && req.session.admin) {
        return next();
    }
    return res.redirect('/admin/login');
};
