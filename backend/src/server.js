require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173'
}));
app.use(express.json());

const sessionRoutes = require('./routes/sessions');
const authRoutes = require('./routes/auth');
const exerciseRoutes = require('./routes/exercises');
const doctorRoutes = require('./routes/doctor');
const adminRoutes = require('./routes/admin');
const patientRoutes = require('./routes/patient');
const caregiverRoutes = require('./routes/caregiver');
const notificationRoutes = require('./routes/notifications');
const { startReminderScheduler } = require('./scheduling/reminders');
const callsRoutes = require('./routes/calls');
const researchRoutes = require('./routes/research');

app.use('/api/sessions', sessionRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/exercises', exerciseRoutes);
app.use('/api/doctor', doctorRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/patient', patientRoutes);
app.use('/api/caregiver', caregiverRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/calls', callsRoutes);
app.use('/api/research', researchRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', mongo: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });
});

const start = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) throw new Error('MONGODB_URI is not set in .env');

    await mongoose.connect(mongoUri);
    console.log(`Connected to MongoDB at ${mongoUri}`);

    const PORT = process.env.PORT || 5001;
    const server = app.listen(PORT, () => {
      console.log(`Backend server running on port ${PORT}`);
      startReminderScheduler();
    });
    server.on('error', (err) => {
      console.error('Server error:', err);
      process.exit(1);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
};

start();
