/**
 * Generates SYNTHETIC patients, plans, sessions, and alerts (all marked synthetic: true)
 * for UI testing ONLY. Synthetic records are excluded from every standard query,
 * export, and reported result.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('./src/db/User');
const Exercise = require('./src/db/Exercise');
const Plan = require('./src/db/Plan');
const Session = require('./src/db/Session');
const Alert = require('./src/db/Alert');
const { buildLongitudinalSeries, analyzeLongitudinalTrends } = require('./src/utils/longitudinal');

async function seedSynthetic() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const doctor =
      (await User.findOne({ role: 'doctor', is_verified: true, synthetic: { $ne: true } })) ||
      (await User.findOneAndUpdate(
        { email: 'synthetic.doctor@test.local' },
        {
          $set: {
            name: 'Synthetic Doctor',
            email: 'synthetic.doctor@test.local',
            password_hash: await bcrypt.hash('password123', 10),
            role: 'doctor',
            is_verified: true,
            synthetic: true
          }
        },
        { upsert: true, new: true }
      ));

    const curl = await Exercise.findOne({ name: 'Right Bicep Curl' });
    if (!curl) throw new Error('Run node seed.js first so Right Bicep Curl exists.');

    const password_hash = await bcrypt.hash('password123', 10);

    const scenarios = [
      {
        name: 'Synthetic Improving Patient',
        email: 'synthetic.improving@test.local',
        // ROM increasing 65 -> 115, Form 70 -> 95, Pain 5 -> 2
        points: [
          { flex: 75, ext: 140, form: 70, pain: 5 },
          { flex: 65, ext: 142, form: 76, pain: 4 },
          { flex: 55, ext: 144, form: 82, pain: 3 },
          { flex: 45, ext: 146, form: 88, pain: 3 },
          { flex: 38, ext: 148, form: 92, pain: 2 },
          { flex: 35, ext: 150, form: 95, pain: 2 }
        ]
      },
      {
        name: 'Synthetic Diverging Patient',
        email: 'synthetic.diverging@test.local',
        // ROM shrinking 105 -> 55, Form 90 -> 60, Pain 2 -> 7
        points: [
          { flex: 40, ext: 145, form: 90, pain: 2 },
          { flex: 48, ext: 140, form: 85, pain: 3 },
          { flex: 55, ext: 135, form: 78, pain: 4 },
          { flex: 62, ext: 130, form: 70, pain: 5 },
          { flex: 70, ext: 125, form: 65, pain: 6 },
          { flex: 75, ext: 120, form: 60, pain: 7 }
        ]
      }
    ];

    for (const sc of scenarios) {
      const patient = await User.findOneAndUpdate(
        { email: sc.email },
        {
          $set: {
            name: sc.name,
            email: sc.email,
            password_hash,
            role: 'patient',
            is_verified: true,
            synthetic: true
          }
        },
        { upsert: true, new: true }
      );

      await Plan.deleteMany({ patient_id: patient._id, synthetic: true });
      await Session.deleteMany({ patient_id: patient._id, synthetic: true });
      await Alert.deleteMany({ patient_id: patient._id, synthetic: true });

      const plan = await Plan.create({
        patient_id: patient._id,
        doctor_id: doctor._id,
        items: [{ exercise_id: curl._id, sets: 3, reps: 10, frequency: 'daily' }],
        active: true,
        synthetic: true
      });

      const createdSessions = [];
      const now = Date.now();
      for (let i = 0; i < sc.points.length; i++) {
        const pt = sc.points[i];
        const createdAt = new Date(now - (sc.points.length - i) * 86400000);
        const sess = await Session.create({
          patient_id: patient._id,
          plan_id: plan._id,
          exercise_id: curl._id,
          reps_completed: 10,
          form_score: pt.form,
          pain_rating: pt.pain,
          landmark_summary: [{ rep_number: 1, peak_flex_angle: pt.flex, peak_extend_angle: pt.ext, was_safe: true }],
          synthetic: true,
          createdAt
        });
        createdSessions.push(sess);
      }

      const series = buildLongitudinalSeries(createdSessions, plan);
      const analysis = analyzeLongitudinalTrends(series, { windowSize: 5 });
      if (analysis.flag === 'divergence') {
        await Alert.create({
          patient_id: patient._id,
          doctor_id: doctor._id,
          exercise_id: curl._id,
          type: 'divergence',
          details: analysis,
          synthetic: true
        });
      }
      console.log(`Seeded ${sc.name} (flag: ${analysis.flag})`);
    }
  } catch (err) {
    console.error(err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

seedSynthetic();
