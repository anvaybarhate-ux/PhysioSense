require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('./src/db/User');
const Exercise = require('./src/db/Exercise');

const seedData = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminEmail || !adminPassword) {
      console.error('ERROR: ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env to seed the admin account.');
      process.exit(1);
    }

    // Run once after setup to create your admin login
    let admin = await User.findOne({ email: adminEmail });
    if (!admin) {
      const password_hash = await bcrypt.hash(adminPassword, 10);
      admin = new User({
        name: 'System Admin',
        email: adminEmail,
        password_hash,
        role: 'admin',
        is_verified: true,
        researcher: true
      });
      await admin.save();
      console.log(`Created Admin account (${adminEmail})`);
    } else {
      if (!admin.researcher) {
        admin.researcher = true;
        await admin.save();
      }
      console.log('Admin account already exists.');
    }

    // Seed researcher=true on developer account if present
    await User.updateOne({ email: 'anvaybarhate@gmail.com' }, { $set: { researcher: true } });

    // Upsert Bicep Curl by name so existing _id and plans stay valid
    const curl = await Exercise.findOneAndUpdate(
      { name: 'Right Bicep Curl' },
      {
        $set: {
          name: 'Right Bicep Curl',
          body_part: 'arm',
          instructions: 'Curl your right arm up towards your shoulder.',
          source: 'library',
          status: 'approved',
          approved_by_admin: true,
          tracking_config: {
            landmark_triplet: ['12', '14', '16'], // rightShoulder, rightElbow, rightWrist
            safe_min: 30,
            safe_max: 150,
            phase_high_threshold: 135,
            phase_low_threshold: 45,
            speed_min_s: 0.8,
            speed_max_s: 5.0,
            consistency_max_sd: 15,
            secondary_check: {
              label: 'elbow drift',
              landmark_triplet: ['24', '12', '14'], // rightHip, rightShoulder, rightElbow
              safe_min: 0,
              safe_max: 35,
              evaluate_at: 'peak_flexion'
            }
          }
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`Upserted Right Bicep Curl (${curl._id}).`);

    // Upsert Squat by name so existing _id and plans stay valid
    const squat = await Exercise.findOneAndUpdate(
      { name: 'Squat' },
      {
        $set: {
          name: 'Squat',
          body_part: 'leg',
          instructions: 'Bend your knees and lower your hips as if sitting in a chair.',
          source: 'library',
          status: 'approved',
          approved_by_admin: true,
          tracking_config: {
            landmark_triplet: ['23', '25', '27'], // leftHip, leftKnee, leftAnkle
            safe_min: 70,
            safe_max: 175,
            phase_high_threshold: 160,
            phase_low_threshold: 100,
            speed_min_s: 0.8,
            speed_max_s: 5.0,
            consistency_max_sd: 15,
            secondary_check: {
              label: 'trunk angle',
              landmark_triplet: ['11', '23', '25'], // leftShoulder, leftHip, leftKnee
              safe_min: 45,
              safe_max: null, // Lower bound only to catch excessive forward lean
              evaluate_at: 'bottom'
            }
          }
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`Upserted Squat (${squat._id}).`);

  } catch (err) {
    console.error(err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
};

seedData();
