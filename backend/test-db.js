const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('./src/db/User');

(async () => {
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  
  await mongoose.connect(uri);
  console.log('Connected to MongoDB via mongodb-memory-server');
  
  const user = new User({
    name: 'Test Doctor',
    email: 'doctor@example.com',
    password_hash: 'hash',
    role: 'doctor'
  });
  
  await user.save();
  console.log('User created:', user._id);
  
  const found = await User.findOne({ email: 'doctor@example.com' });
  console.log('User found:', found.name, 'Verified:', found.is_verified);
  
  await mongoose.disconnect();
  await mongod.stop();
})();
