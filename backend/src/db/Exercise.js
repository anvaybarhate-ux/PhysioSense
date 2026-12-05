const mongoose = require('mongoose');

const ExerciseSchema = new mongoose.Schema({
  name: { type: String, required: true },
  body_part: { type: String, required: true },
  safe_angle_ranges: { type: Object, default: {} },
  instructions: { type: String },
  
  // A real upload flow (e.g., Cloudinary) can be added later without any schema change, 
  // since this field is always just a plain external URL string. Do NOT store video files in DB.
  demo_video_url: { type: String },
  
  // Workstream A: Config-driven exercise tracking
  tracking_config: {
    landmark_triplet: [String], // e.g. ['rightShoulder', 'rightElbow', 'rightWrist']
    safe_min: Number,
    safe_max: Number,
    phase_high_threshold: Number,
    phase_low_threshold: Number
  },

  // Library vs Patient-submitted
  source: { type: String, enum: ['library', 'patient_submitted'], default: 'library' },
  submitted_by_patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  
  status: { 
    type: String, 
    enum: ['pending', 'approved', 'rejected'],
    default: function() { return this.source === 'library' ? 'approved' : 'pending'; }
  },
  approved_by_doctor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  rejection_reason: { type: String },
  
  approved_by_admin: { type: Boolean, default: false } // For global library
});

module.exports = mongoose.model('Exercise', ExerciseSchema);
