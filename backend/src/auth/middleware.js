const jwt = require('jsonwebtoken');
const User = require('../db/User');
const Plan = require('../db/Plan');
const Exercise = require('../db/Exercise');
const CaregiverLink = require('../db/CaregiverLink');

const authenticate = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'No token provided' } });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid token' } });
  }
};

const requireRole = (roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient permissions' } });
  }
  next();
};

const requireVerifiedDoctor = async (req, res, next) => {
  if (req.user.role === 'doctor') {
    const user = await User.findById(req.user.id);
    if (!user || !user.is_verified) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Doctor account pending verification' } });
    }
  }
  next();
};

const verifyDoctorPatientLink = async (req, res, next) => {
  const patientId = req.params.patientId || req.body.patient_id;
  try {
    const activePlan = await Plan.findOne({ doctor_id: req.user.id, patient_id: patientId, active: true });
    if (!activePlan) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to view/modify this patient' } });
    }
    next();
  } catch (error) {
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: error.message } });
  }
};

const verifyPatientPlanOwnership = async (req, res, next) => {
  const patientId = req.user.id;
  let planId = req.body.plan_id;
  
  if (!planId) {
    const activePlan = await Plan.findOne({ patient_id: patientId, active: true });
    if (activePlan) {
      req.body.plan_id = activePlan._id.toString();
      planId = req.body.plan_id;
    } else {
      return next(); // Self-guided session (nullable)
    }
  }
  
  try {
    const plan = await Plan.findById(planId);
    if (!plan || plan.patient_id.toString() !== patientId) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Plan does not belong to you' } });
    }
    next();
  } catch (error) {
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: error.message } });
  }
};

const verifyExerciseInPlan = async (req, res, next) => {
  const planId = req.body.plan_id;
  const exerciseId = req.body.exercise_id;
  
  // If either is missing, there's nothing to check here (ownership handles plan, validation handles missing exercise_id later)
  if (!planId || !exerciseId) return next();

  try {
    const plan = await Plan.findById(planId);
    if (!plan) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Plan not found' } });
    
    const exerciseExistsInPlan = plan.items.some(item => item.exercise_id.toString() === exerciseId);
    if (!exerciseExistsInPlan) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Exercise is not assigned in this plan' } });
    }
    
    next();
  } catch (error) {
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: error.message } });
  }
};

const verifyExerciseApproved = async (req, res, next) => {
  try {
    // When a doctor assigns a plan, we need to check ALL exercises in the items array
    let exerciseIds = [];
    if (req.body.items && Array.isArray(req.body.items)) {
      exerciseIds = req.body.items.map(item => item.exercise_id);
    } else if (req.body.exercise_id) {
      exerciseIds = [req.body.exercise_id]; // Admin approving a single exercise, etc.
    }
    
    if (exerciseIds.length === 0) return next();

    const exercises = await Exercise.find({ _id: { $in: exerciseIds } });
    const unapproved = exercises.filter(ex => ex.status !== 'approved');
    
    if (unapproved.length > 0) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Cannot assign unapproved exercises' } });
    }

    // Personal exercises are scoped to the submitting patient only
    if (req.params.patientId) {
      const wrongPatient = exercises.filter(
        ex => ex.source === 'patient_submitted' && ex.submitted_by_patient_id?.toString() !== req.params.patientId
      );
      if (wrongPatient.length > 0) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Cannot assign another patient\'s personal exercise' } });
      }
    }
    next();
  } catch (error) {
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: error.message } });
  }
};

const verifyCaregiverLink = async (req, res, next) => {
  const patientId = req.params.patientId;
  if (!patientId) return next();
  try {
    const link = await CaregiverLink.findOne({
      caregiver_id: req.user.id,
      patient_id: patientId,
      status: 'approved'
    });
    if (!link) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No approved caregiver link for this patient' } });
    }
    next();
  } catch (error) {
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: error.message } });
  }
};

const requireResearcherOrAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select('role researcher').lean();
    if (!user || (!user.researcher && user.role !== 'admin')) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Researcher or admin access required' } });
    }
    next();
  } catch (error) {
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: error.message } });
  }
};

module.exports = {
  authenticate,
  requireRole,
  requireVerifiedDoctor,
  verifyDoctorPatientLink,
  verifyPatientPlanOwnership,
  verifyExerciseInPlan,
  verifyExerciseApproved,
  verifyCaregiverLink,
  requireResearcherOrAdmin
};
