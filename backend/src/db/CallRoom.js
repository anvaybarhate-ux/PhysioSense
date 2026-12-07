const mongoose = require('mongoose');

const CallRoomSchema = new mongoose.Schema({
  doctor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  patient_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  channel_name: { type: String, required: true, trim: true },
  status: { type: String, enum: ['active', 'ended'], default: 'active' },
  started_at: { type: Date, default: Date.now },
  ended_at: { type: Date, default: null }
});

module.exports = mongoose.model('CallRoom', CallRoomSchema);
