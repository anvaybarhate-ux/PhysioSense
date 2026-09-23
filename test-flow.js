const API = 'http://localhost:5001/api';

async function fetchAPI(endpoint, method = 'GET', body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  
  const res = await fetch(`${API}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null
  });
  
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API Error: ${method} ${endpoint} failed: ${text}`);
  }
  return res.json();
}

async function runTest() {
  try {
    const timestamp = Date.now();
    const pEmail = `patient${timestamp}@test.com`;
    const dEmail = `doctor${timestamp}@test.com`;
    const password = 'password123';

    console.log('1. Register Patient');
    await fetchAPI('/auth/register', 'POST', {
      name: 'Test Patient',
      email: pEmail,
      password,
      role: 'patient'
    });

    console.log('2. Register Doctor');
    await fetchAPI('/auth/register', 'POST', {
      name: 'Test Doctor',
      email: dEmail,
      password,
      role: 'doctor'
    });

    console.log('3. Login Admin');
    const aLogin = await fetchAPI('/auth/login', 'POST', {
      email: 'admin@physiosense.com',
      password: 'admin123'
    });
    const aToken = aLogin.token;

    console.log('4. Admin Verifies Doctor');
    const dPreLogin = await fetchAPI('/auth/login', 'POST', {
      email: dEmail,
      password
    });
    const dId = dPreLogin.user.id;
    await fetchAPI(`/admin/doctors/${dId}/verify`, 'PATCH', null, aToken);

    console.log('5. Login Doctor');
    const dLogin = await fetchAPI('/auth/login', 'POST', {
      email: dEmail,
      password
    });
    const dToken = dLogin.token;

    console.log('5b. Login Patient');
    const pLogin = await fetchAPI('/auth/login', 'POST', {
      email: pEmail,
      password
    });
    const pToken = pLogin.token;
    const pId = pLogin.user.id;

    console.log('Fetching Approved Exercises');
    const exRes = await fetchAPI('/exercises/approved', 'GET', null, dToken);
    const curl = exRes.find(e => e.name === 'Right Bicep Curl');
    const squat = exRes.find(e => e.name === 'Squat');
    if (!curl || !squat) throw new Error("Missing curl or squat in DB");

    console.log('6. Doctor Assigns Plan (Only Bicep Curl)');
    await fetchAPI(`/doctor/patients/${pId}/plan`, 'POST', {
      items: [
        { exercise_id: curl._id, sets: 3, reps: 10, frequency: "daily" }
      ]
    }, dToken);

    console.log('8. Patient Submits Sessions');
    console.log(' - Submitting Bicep Curl (Expect Success)');
    await fetchAPI('/sessions', 'POST', {
      exercise_id: curl._id,
      reps_completed: 10,
      pain_rating: 2,
      form_score: 85,
      duration_seconds: 60,
      landmark_summary: [{ rep_number: 1 }]
    }, pToken);

    console.log(' - Submitting Squat (Expect Rejection)');
    let rejected = false;
    try {
      await fetchAPI('/sessions', 'POST', {
        exercise_id: squat._id,
        reps_completed: 12,
        pain_rating: 1,
        form_score: 90,
        duration_seconds: 70,
        landmark_summary: [{ rep_number: 1 }]
      }, pToken);
    } catch (e) {
      if (e.message.includes('Exercise is not assigned in this plan')) {
        rejected = true;
      }
    }
    
    if (!rejected) {
      throw new Error("Squat was NOT rejected! verifyExerciseInPlan failed to block unassigned exercise.");
    }
    console.log('   -> Squat successfully rejected by verifyExerciseInPlan');

    console.log('9. Doctor Views Patient Trends');
    const trends = await fetchAPI(`/doctor/patients/${pId}/trends`, 'GET', null, dToken);
    if (!trends || !trends.sessions || trends.sessions.length < 1) {
        throw new Error("Trends not showing the session");
    }

    console.log('10. Admin Views Audit Logs');
    const logs = await fetchAPI('/admin/audit-logs', 'GET', null, aToken);
    const planLog = logs.data.find(l => l.action === 'assign_plan' || l.action === 'ASSIGN_PLAN');
    if (!planLog) throw new Error("Audit log missing ASSIGN_PLAN entry");

    console.log('ALL TESTS PASSED! FULL FLOW WORKS LOCALLY!');
  } catch (err) {
    console.error('TEST FAILED:', err.message);
  }
}

runTest();
