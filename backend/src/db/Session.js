const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema({
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  plan_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null },
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true }, // Added for tracking specific exercise
  reps_completed: { type: Number, required: true },
  form_score: { type: Number, min: 0, max: 100, required: true },
  breakdown_score: { type: Number, min: 0, max: 100, default: null },
  pain_rating: { type: Number, min: 0, max: 10, required: true },
  threshold_mode: { type: String, enum: ['fixed', 'adaptive'], default: 'fixed' },
  angle_space: { type: String, enum: ['2d', '3d'], default: '2d' },
  injury_profile: { type: String, default: 'none' },
  confidence: { type: Number, min: 0, max: 1, default: null },
  stability: { type: Number, min: 0, max: 1, default: null },
  low_confidence: { type: Boolean, default: false },
  self_guided: { type: Boolean, default: false },
  assessment_breakdown: { type: mongoose.Schema.Types.Mixed, default: null },
  landmark_summary: { type: mongoose.Schema.Types.Mixed, default: [] },
  synthetic: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Session', SessionSchema);
