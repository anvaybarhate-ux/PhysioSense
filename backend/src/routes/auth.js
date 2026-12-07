const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../db/User');

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    
    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Missing fields' } });
    }

    if (!['patient', 'doctor', 'caregiver', 'public'].includes(role)) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Role must be patient, doctor, caregiver, or public' } });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Email already in use' } });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const is_verified = role === 'doctor' ? false : true;

    const user = new User({
      name,
      email,
      password_hash,
      role,
      is_verified
    });

    await user.save();
    res.status(201).json({ message: 'User registered successfully' });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Registration failed' } });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Missing email or password' } });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' } });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' } });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role, is_verified: user.is_verified, researcher: Boolean(user.researcher) },
      process.env.JWT_SECRET || 'secret',
      { expiresIn: '30d' }
    );

    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        role: user.role,
        is_verified: user.is_verified,
        researcher: Boolean(user.researcher)
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Login failed' } });
  }
});

module.exports = router;
