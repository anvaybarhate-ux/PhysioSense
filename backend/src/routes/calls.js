const express = require('express');
const { RtcTokenBuilder, RtcRole } = require('agora-token');
const CallRoom = require('../db/CallRoom');
const Plan = require('../db/Plan');
const AuditLog = require('../db/AuditLog');
const { authenticate, requireRole, requireVerifiedDoctor } = require('../auth/middleware');

function deriveChannelName(doctorId, patientId) {
  return `physio_${String(doctorId)}_${String(patientId)}`;
}

function userIdToAgoraUid(userId) {
  const hex = String(userId).replace(/[^a-fA-F0-9]/g, '').slice(-8) || '1';
  const num = parseInt(hex, 16) >>> 1;
  return num > 0 ? num : 1;
}

function createCallsRouter({ tokenBuilder = RtcTokenBuilder } = {}) {
  const router = express.Router();
  router.use(authenticate);

  // POST /api/calls/start (verified doctor only, linked patient required)
  router.post('/start', requireRole(['doctor']), requireVerifiedDoctor, async (req, res) => {
    try {
      const { patient_id } = req.body || {};
      if (!patient_id) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'patient_id is required' } });
      }

      const activePlan = await Plan.findOne({ doctor_id: req.user.id, patient_id, active: true }).lean();
      if (!activePlan) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Only a linked doctor-patient pair may start a call' }
        });
      }

      // Close any previously active rooms for this pair
      await CallRoom.updateMany(
        { doctor_id: req.user.id, patient_id, status: 'active' },
        { $set: { status: 'ended', ended_at: new Date() } }
      );

      const channelName = deriveChannelName(req.user.id, patient_id);
      const room = await CallRoom.create({
        doctor_id: req.user.id,
        patient_id,
        channel_name: channelName,
        status: 'active',
        started_at: new Date()
      });

      await AuditLog.create({
        actor_id: req.user.id,
        action: 'START_VIDEO_CALL',
        target_type: 'CallRoom',
        target_id: room._id
      });

      res.status(201).json(room);
    } catch (error) {
      console.error('Start video call error:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to start call' } });
    }
  });

  // GET /api/calls/active (for patient or doctor)
  router.get('/active', requireRole(['doctor', 'patient']), async (req, res) => {
    try {
      if (req.user.role === 'patient') {
        const room = await CallRoom.findOne({ patient_id: req.user.id, status: 'active' })
          .populate('doctor_id', 'name email')
          .sort({ started_at: -1 })
          .lean();
        return res.json({ room: room || null });
      }

      const rooms = await CallRoom.find({ doctor_id: req.user.id, status: 'active' })
        .populate('patient_id', 'name email')
        .sort({ started_at: -1 })
        .lean();
      return res.json({ room: rooms[0] || null, rooms });
    } catch (error) {
      console.error('Get active calls error:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch active call' } });
    }
  });

  // POST /api/calls/:id/end (either linked doctor or patient in the room)
  router.post('/:id/end', requireRole(['doctor', 'patient']), async (req, res) => {
    try {
      const room = await CallRoom.findById(req.params.id);
      if (!room) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Call room not found' } });
      }

      const isParticipant =
        room.doctor_id.toString() === req.user.id || room.patient_id.toString() === req.user.id;
      if (!isParticipant) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Not authorized to end this call' }
        });
      }

      if (room.status !== 'ended') {
        room.status = 'ended';
        room.ended_at = new Date();
        await room.save();

        await AuditLog.create({
          actor_id: req.user.id,
          action: 'END_VIDEO_CALL',
          target_type: 'CallRoom',
          target_id: room._id
        });
      }

      res.json(room);
    } catch (error) {
      console.error('End video call error:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to end call' } });
    }
  });

  // POST /api/calls/token (linked doctor-patient pair only)
  router.post('/token', requireRole(['doctor', 'patient']), async (req, res) => {
    try {
      const appId = process.env.AGORA_APP_ID;
      const appCertificate = process.env.AGORA_APP_CERTIFICATE;
      if (!appId || !appCertificate) {
        return res.status(503).json({
          error: { code: 'SERVICE_UNAVAILABLE', message: 'Agora credentials are not configured' }
        });
      }

      const body = req.body || {};
      let doctorId = body.doctor_id;
      let patientId = body.patient_id;

      if (body.room_id) {
        const room = await CallRoom.findById(body.room_id).lean();
        if (!room) {
          return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Call room not found' } });
        }
        doctorId = room.doctor_id.toString();
        patientId = room.patient_id.toString();
      } else {
        if (req.user.role === 'doctor' && !doctorId) doctorId = req.user.id;
        if (req.user.role === 'patient' && !patientId) patientId = req.user.id;
      }

      if (!doctorId || !patientId) {
        return res.status(400).json({
          error: { code: 'BAD_REQUEST', message: 'doctor_id and patient_id (or room_id) are required' }
        });
      }

      // Caller must be one of the two participants
      const isCallerParticipant =
        (req.user.role === 'doctor' && String(doctorId) === req.user.id) ||
        (req.user.role === 'patient' && String(patientId) === req.user.id);
      if (!isCallerParticipant) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'You may only request a token for your own call' }
        });
      }

      // Must be a linked doctor-patient pair via active Plan
      const activePlan = await Plan.findOne({ doctor_id: doctorId, patient_id: patientId, active: true }).lean();
      if (!activePlan) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Only a linked doctor-patient pair may receive a call token' }
        });
      }

      const channelName = deriveChannelName(doctorId, patientId);
      const uid = userIdToAgoraUid(req.user.id);
      const expirationInSeconds = 3600;
      const nowSeconds = Math.floor(Date.now() / 1000);
      const privilegeExpiredTs = nowSeconds + expirationInSeconds;

      const token = tokenBuilder.buildTokenWithUid(
        appId,
        appCertificate,
        channelName,
        uid,
        RtcRole.PUBLISHER,
        expirationInSeconds,
        privilegeExpiredTs
      );

      res.json({
        token,
        appId,
        channelName,
        uid,
        expiresAt: privilegeExpiredTs
      });
    } catch (error) {
      console.error('Generate Agora token error:', error);
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to generate call token' } });
    }
  });

  return router;
}

const defaultRouter = createCallsRouter();
defaultRouter.createCallsRouter = createCallsRouter;
defaultRouter.deriveChannelName = deriveChannelName;
module.exports = defaultRouter;
