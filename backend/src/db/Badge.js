const mongoose = require('mongoose');

const BadgeSchema = new mongoose.Schema({
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  code: { type: String, required: true },
  awarded_at: { type: Date, default: Date.now }
});

BadgeSchema.index({ patient_id: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('Badge', BadgeSchema);
