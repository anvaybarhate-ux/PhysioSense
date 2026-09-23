require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./src/db/User');
const Exercise = require('./src/db/Exercise');
const Plan = require('./src/db/Plan');
const Session = require('./src/db/Session');

const runTest = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to DB');

    // Make sure models load
    console.log('Models loaded successfully.');

    const patient = new User({ name: 'Test Patient', email: 'p@test.com', password_hash: 'hash', role: 'patient' });
    const doctor = new User({ name: 'Test Doctor', email: 'd@test.com', password_hash: 'hash', role: 'doctor' });
    await patient.save();
    await doctor.save();

    const exercise = new Exercise({ 
      name: 'Test Curl', 
      body_part: 'arm', 
      demo_video_url: 'https://youtube.com/watch?v=123',
      source: 'patient_submitted',
      submitted_by_patient_id: patient._id,
      status: 'pending'
    });
    await exercise.save();

    const plan = new Plan({
      patient_id: patient._id,
      doctor_id: doctor._id,
      items: [{
        exercise_id: exercise._id,
        sets: 3,
        reps: 10,
        frequency: 'daily'
      }]
    });
    await plan.save();

    console.log('Successfully created test User, Exercise, and Plan records!');

    // Cleanup
    await User.deleteMany({ email: { $in: ['p@test.com', 'd@test.com'] } });
    await Exercise.findByIdAndDelete(exercise._id);
    await Plan.findByIdAndDelete(plan._id);
    
  } catch (err) {
    console.error('Test failed:', err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
};

runTest();
