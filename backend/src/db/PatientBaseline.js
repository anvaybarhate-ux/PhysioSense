const mongoose = require('mongoose');

const PatientBaselineSchema = new mongoose.Schema({
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true },
  created_at: { type: Date, default: Date.now },
  n_reps: { type: Number, required: true, min: 1 },
  rom_min: { type: Number, required: true },
  rom_max: { type: Number, required: true },
  rom_mean: { type: Number, required: true },
  rom_sd: { type: Number, required: true },
  mean_velocity: { type: Number, required: true },
  mean_rep_duration_s: { type: Number, required: true },
  consistency_cv: { type: Number, required: true },
  angle_space: { type: String, enum: ['2d', '3d'], default: '2d' },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  approved_by_doctor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  rejection_reason: { type: String }
});

module.exports = mongoose.model('PatientBaseline', PatientBaselineSchema);

