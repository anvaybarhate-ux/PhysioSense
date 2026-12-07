const mongoose = require('mongoose');

const ResearchRecordingSchema = new mongoose.Schema({
  recorded_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  subject_id: { type: String, required: true, trim: true },
  consent: { type: Boolean, required: true },
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true },
  exercise_name: { type: String },
  intended_label: {
    type: String,
    enum: [
      'correct',
      'insufficient_rom',
      'excessive_rom',
      'wrong_alignment',
      'too_fast',
      'incomplete_rep',
      'compensation'
    ],
    required: true
  },
  viewpoint: { type: String, enum: ['front', 'side', '45deg'], required: true },
  lighting: { type: String, enum: ['bright', 'normal', 'low'], required: true },
  distance: { type: String, enum: ['near', 'medium', 'far'], required: true },
  background: { type: String, enum: ['plain', 'cluttered'], required: true },
  occlusion: { type: String, enum: ['none', 'partial'], required: true },
  threshold_mode: { type: String, enum: ['fixed', 'adaptive'], default: 'fixed' },
  frames: {
    type: [
      {
        _id: false,
        frame_index: Number,
        timestamp_ms: Number,
        landmarks_2d: mongoose.Schema.Types.Mixed,
        world_landmarks_3d: mongoose.Schema.Types.Mixed,
        visibility: Number,
        tracked_angle: Number
      }
    ],
    default: []
  },
  reps: {
    type: [
      {
        _id: false,
        rep_number: Number,
        start_frame: Number,
        end_frame: Number,
        phase_boundaries: {
          start_ext_frame: Number,
          flex_enter_frame: Number,
          end_ext_frame: Number
        },
        temporal_features: mongoose.Schema.Types.Mixed
      }
    ],
    default: []
  },
  instrumentation: {
    type: {
      _id: false,
      median_processing_ms: Number,
      p95_processing_ms: Number,
      median_latency_ms: Number,
      p95_latency_ms: Number,
      average_fps: Number,
      sample_count: Number
    },
    default: null
  },
  created_at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('ResearchRecording', ResearchRecordingSchema);
