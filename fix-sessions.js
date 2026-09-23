const fs = require('fs');
const file = 'backend/src/routes/sessions.js';
let content = fs.readFileSync(file, 'utf8');
content = content.replace(
  "const { plan_id, exercise_id, reps_completed, form_score, pain_rating, landmark_summary } = req.body;",
  "let { plan_id, exercise_id, reps_completed, form_score, pain_rating, landmark_summary } = req.body;\n\n    if (!plan_id) {\n      const activePlan = await require('../db/Plan').findOne({ patient_id: req.user.id, active: true });\n      if (activePlan) plan_id = activePlan._id;\n    }"
);
fs.writeFileSync(file, content);
