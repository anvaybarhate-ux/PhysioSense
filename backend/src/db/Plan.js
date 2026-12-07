const mongoose = require('mongoose');

const PlanSchema = new mongoose.Schema({
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  doctor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  start_date: { type: Date, default: Date.now },
  items: [{
    exercise_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Exercise', required: true },
    sets: { type: Number, required: true },
    reps: { type: Number, required: true },
    frequency: { type: String, required: true },
    injury_profile: {
      type: String,
      enum: ['none', 'post_op_knee', 'shoulder_impingement', 'low_back_pain', 'elbow_tendinopathy'],
      default: 'none'
    },
    limit_overrides: {
      safe_min: Number,
      safe_max: Number
    }
  }],
  active: { type: Boolean, default: true },
  synthetic: { type: Boolean, default: false }
});

module.exports = mongoose.model('Plan', PlanSchema);
