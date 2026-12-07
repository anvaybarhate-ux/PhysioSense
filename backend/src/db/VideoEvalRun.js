const mongoose = require('mongoose');

const VideoEvalRunSchema = new mongoose.Schema({
  evaluated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true },
  exercise_name: { type: String },
  source: { type: String, enum: ['internet', 'synthetic'], required: true },
  url_or_id: { type: String, required: true, trim: true },
  license: { type: String, default: '', trim: true },
  clip_start_s: { type: Number, required: true, min: 0 },
  clip_end_s: { type: Number, required: true, min: 0 },
  system_rep_count: { type: Number, required: true, min: 0 },
  manual_rep_count: { type: Number, required: true, min: 0 },
  rep_count_accuracy_pct: { type: Number, required: true },
  median_latency_ms: { type: Number, required: true, min: 0 },
  p95_latency_ms: { type: Number, required: true, min: 0 },
  average_fps: { type: Number, required: true, min: 0 },
  valid_landmark_pct: { type: Number, required: true, min: 0, max: 100 },
  total_frames: { type: Number, default: 0, min: 0 },
  valid_landmark_frames: { type: Number, default: 0, min: 0 },
  created_at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('VideoEvalRun', VideoEvalRunSchema);
