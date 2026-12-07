const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true },
  message: { type: String, required: true },
  read: { type: Boolean, default: false },
  created_at: { type: Date, default: Date.now },
  // Metadata for per-day idempotency
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', default: null },
  day_key: { type: String, required: true }
});

NotificationSchema.index(
  { user_id: 1, type: 1, patient_id: 1, exercise_id: 1, day_key: 1 },
  { unique: true }
);

module.exports = mongoose.model('Notification', NotificationSchema);
