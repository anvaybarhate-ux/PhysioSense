const mongoose = require('mongoose');

const CaregiverLinkSchema = new mongoose.Schema({
  caregiver_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  invited_email: { type: String, required: true, lowercase: true, trim: true },
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'revoked'],
    default: 'pending'
  },
  invited_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  created_at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('CaregiverLink', CaregiverLinkSchema);
