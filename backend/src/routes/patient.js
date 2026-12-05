const express = require('express');
const router = express.Router();
const Plan = require('../db/Plan');
const { authenticate, requireRole } = require('../auth/middleware');

router.use(authenticate, requireRole(['patient']));

// GET /api/patient/plan
router.get('/plan', async (req, res) => {
  try {
    const activePlan = await Plan.findOne({ patient_id: req.user.id, active: true })
                                 .populate('items.exercise_id');
    if (!activePlan) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No active plan found' } });
    }
    res.json(activePlan);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch plan' } });
  }
});

module.exports = router;
