const express = require('express');
const session = require('express-session');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8833;

// Body parsing middleware MUST come before session
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session configuration
app.use(session({
  name: 's3-file-manager-sid',
  secret: process.env.SESSION_SECRET || 'your-secret-key-change-this',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false, // Must be false for non-HTTPS
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: 'strict',
    path: '/'
  }
}));

// Debug middleware to log session info
app.use((req, res, next) => {
  console.log(`[${req.method}] ${req.path} - Session ID: ${req.sessionID}, User: ${req.session.user?.username || 'none'}`);
  next();
});

const authRoutes = require('./routes/auth');
const s3Routes = require('./routes/s3');
const { requireAuth } = require('./middleware/auth');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Trust proxy if behind a reverse proxy (Docker/nginx)
app.set('trust proxy', 1);

app.use(express.static(path.join(__dirname, 'public')));

app.use('/auth', authRoutes);
app.use('/api/s3', requireAuth, s3Routes);

app.get('/', requireAuth, (req, res) => {
  console.log('Index route - User:', req.session.user);
  res.render('index', { user: req.session.user });
});

app.get('/login', (req, res) => {
  console.log('Login route - Session user:', req.session.user);
  if (req.session.user && req.session.user.authenticated) {
    console.log('User already authenticated, redirecting to /');
    return res.redirect('/');
  }
  res.render('login', { error: null });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n========================================`);
  console.log(`S3 File Manager Server`);
  console.log(`========================================`);
  console.log(`Server running on port ${PORT}`);
  console.log(`URL: http://localhost:${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Dev Mode: ${process.env.DEV_MODE === 'true' ? 'ENABLED (bypassing Wikibase)' : 'DISABLED'}`);
  console.log(`========================================\n`);
});