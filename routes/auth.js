const express = require('express');
const axios = require('axios');
const router = express.Router();

const WIKIBASE_URL = process.env.WIKIBASE_URL || 'https://base.semlab.io';
const WIKIBASE_API_URL = `${WIKIBASE_URL}/w/api.php`;

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    // Development mode - bypass Wikibase authentication
    if (process.env.DEV_MODE === 'true') {
      console.log('DEV_MODE: Bypassing Wikibase authentication for user:', username);
      req.session.user = {
        username: username,
        wikibaseUserId: 'dev-user',
        authenticated: true
      };
      
      return req.session.save((err) => {
        if (err) {
          console.error('Session save error:', err);
          return res.status(500).json({ error: 'Failed to save session' });
        }
        
        console.log('DEV_MODE: Session saved for user:', username);
        return res.json({ 
          success: true, 
          message: 'Login successful (DEV MODE)',
          user: req.session.user
        });
      });
    }

    // Step 1: Get login token
    const tokenResponse = await axios.get(WIKIBASE_API_URL, {
      params: {
        action: 'query',
        meta: 'tokens',
        type: 'login',
        format: 'json'
      }
    });

    const loginToken = tokenResponse.data.query.tokens.logintoken;
    const cookies = tokenResponse.headers['set-cookie'];

    // Step 2: Attempt login
    const loginResponse = await axios.post(WIKIBASE_API_URL, 
      new URLSearchParams({
        action: 'login',
        lgname: username,
        lgpassword: password,
        lgtoken: loginToken,
        format: 'json'
      }), {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Cookie': cookies ? cookies.join('; ') : ''
        }
      }
    );

    if (loginResponse.data.login && loginResponse.data.login.result === 'Success') {
      // Authentication successful
      req.session.user = {
        username: username,
        wikibaseUserId: loginResponse.data.login.lguserid,
        authenticated: true
      };

      // Save session and send response
      req.session.save((err) => {
        if (err) {
          console.error('Session save error:', err);
          return res.status(500).json({ error: 'Failed to save session' });
        }
        
        console.log('Session saved successfully for user:', req.session.user.username);
        res.json({ 
          success: true, 
          message: 'Login successful',
          user: req.session.user
        });
      });
    } else {
      // Authentication failed
      res.status(401).json({ 
        error: 'Invalid credentials',
        details: loginResponse.data.login ? loginResponse.data.login.reason : 'Unknown error'
      });
    }
  } catch (error) {
    console.error('Authentication error:', error.response?.data || error.message);
    res.status(500).json({ 
      error: 'Authentication failed',
      details: error.response?.data || error.message
    });
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to logout' });
    }
    res.clearCookie('connect.sid');
    res.json({ success: true, message: 'Logged out successfully' });
  });
});

router.get('/check', (req, res) => {
  if (req.session.user && req.session.user.authenticated) {
    res.json({ 
      authenticated: true, 
      user: req.session.user 
    });
  } else {
    res.json({ authenticated: false });
  }
});

module.exports = router;