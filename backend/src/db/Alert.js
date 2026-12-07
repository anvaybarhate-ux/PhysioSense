const mongoose = require('mongoose');

const AlertSchema = new mongoose.Schema({
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  doctor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', default: null },
  type: { type: String, required: true, default: 'divergence' },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
  created_at: { type: Date, default: Date.now },
  resolved: { type: Boolean, default: false },
  resolved_at: { type: Date, default: null },
  synthetic: { type: Boolean, default: false }
});

module.exports = mongoose.model('Alert', AlertSchema);
