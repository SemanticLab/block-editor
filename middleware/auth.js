const requireAuth = (req, res, next) => {
  if (req.session && req.session.user && req.session.user.authenticated) {
    return next();
  }
  
  // For API calls, return JSON error
  if (req.xhr || (req.headers.accept && req.headers.accept.indexOf('json') > -1)) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  
  // For page requests, redirect to login
  res.redirect('/login');
};

module.exports = { requireAuth };