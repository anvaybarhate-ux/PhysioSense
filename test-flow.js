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

    console.log('5c. Verify Patient Sees No Plan Before Assignment');
    let noPlan404 = false;
    try {
      await fetchAPI('/patient/plan', 'GET', null, pToken);
    } catch (e) {
      if (e.message.includes('No active plan found') || e.message.includes('NOT_FOUND')) {
        noPlan404 = true;
      }
    }
    if (!noPlan404) throw new Error('Expected 404 for patient with no plan');

    console.log('5d. Verify Doctor Sees New Patient in /doctor/patients/all');
    const allPatients = await fetchAPI('/doctor/patients/all', 'GET', null, dToken);
    if (!allPatients.some(p => p._id === pId)) {
      throw new Error('Newly registered patient not visible in /doctor/patients/all');
    }

    console.log('Fetching Approved Exercises');
    const exRes = await fetchAPI('/exercises/approved', 'GET', null, dToken);
    const curl = exRes.find(e => e.name === 'Right Bicep Curl');
    const squat = exRes.find(e => e.name === 'Squat');
    if (!curl || !squat) throw new Error("Missing curl or squat in DB");

    console.log('6. Doctor Assigns Plan (Only Bicep Curl)');
    const assignedPlan = await fetchAPI(`/doctor/patients/${pId}/plan`, 'POST', {
      items: [
        { exercise_id: curl._id, sets: 3, reps: 10, frequency: "daily" }
      ]
    }, dToken);

    console.log('7. Verify Patient Sees ONLY Assigned Exercise (GET /api/patient/plan)');
    const patientPlan = await fetchAPI('/patient/plan', 'GET', null, pToken);
    if (!patientPlan || !Array.isArray(patientPlan.items) || patientPlan.items.length !== 1) {
      throw new Error(`Expected exactly 1 exercise in patient plan, got ${patientPlan?.items?.length}`);
    }
    const assignedExId = patientPlan.items[0].exercise_id._id || patientPlan.items[0].exercise_id;
    if (assignedExId !== curl._id) {
      throw new Error(`Expected assigned exercise ${curl._id}, got ${assignedExId}`);
    }

    console.log('8. Patient Submits Sessions');
    console.log(' - Submitting Bicep Curl with plan_id (Expect Success)');
    await fetchAPI('/sessions', 'POST', {
      plan_id: patientPlan._id,
      exercise_id: curl._id,
      reps_completed: 10,
      pain_rating: 2,
      form_score: 85,
      duration_seconds: 60,
      landmark_summary: [{ rep_number: 1, peak_flex_angle: 40, peak_extend_angle: 145, was_safe: true }]
    }, pToken);

    console.log(' - Submitting Squat (Expect Rejection)');
    let rejected = false;
    try {
      await fetchAPI('/sessions', 'POST', {
        plan_id: patientPlan._id,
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
    const loggedSession = trends.sessions.find(s => (s.exercise_id?._id || s.exercise_id) === curl._id && s.reps_completed === 10);
    if (!loggedSession) {
      throw new Error("Trends missing the submitted Bicep Curl session");
    }

    console.log('10. Admin Views Audit Logs');
    const logs = await fetchAPI('/admin/audit-logs', 'GET', null, aToken);
    const planLog = logs.data.find(l =>
      (l.action === 'assign_plan' || l.action === 'ASSIGN_PLAN') &&
      (l.actor_id?._id === dId || l.actor_id === dId) &&
      (l.target_id === assignedPlan._id || l.target_id === pId)
    );
    if (!planLog) throw new Error("Audit log missing assign_plan entry for this doctor/plan");

    console.log('11. Personal Exercise Flow (Side = Left)');
    const personalEx = await fetchAPI('/exercises/personal', 'POST', {
      name: `Left Bicep Curl ${timestamp}`,
      body_part: 'arm',
      instructions: 'Curl your left arm'
    }, pToken);

    const approvedPersonal = await fetchAPI(`/doctor/exercises/${personalEx._id}/approve`, 'PATCH', {
      tracking_config: {
        joint_preset: 'elbow',
        side: 'left',
        safe_min: 30,
        phase_low_threshold: 45,
        phase_high_threshold: 135,
        safe_max: 150
      }
    }, dToken);
    if (JSON.stringify(approvedPersonal.tracking_config.landmark_triplet) !== JSON.stringify(['11', '13', '15'])) {
      throw new Error(`Expected left elbow triplet ['11','13','15'], got ${JSON.stringify(approvedPersonal.tracking_config.landmark_triplet)}`);
    }

    await fetchAPI(`/doctor/patients/${pId}/plan`, 'POST', {
      items: [{ exercise_id: personalEx._id, sets: 2, reps: 8, frequency: 'daily' }]
    }, dToken);

    const updatedPlan = await fetchAPI('/patient/plan', 'GET', null, pToken);
    const returnedEx = updatedPlan.items?.[0]?.exercise_id;
    if (!returnedEx || returnedEx._id !== personalEx._id) {
      throw new Error('Patient plan did not return the assigned personal exercise');
    }
    if (JSON.stringify(returnedEx.tracking_config.landmark_triplet) !== JSON.stringify(['11', '13', '15'])) {
      throw new Error(`Patient plan returned wrong landmark_triplet: ${JSON.stringify(returnedEx.tracking_config.landmark_triplet)}`);
    }
    console.log('   -> Personal exercise approved with side=left and returned in patient plan with triplet [11, 13, 15]');

    console.log('ALL TESTS PASSED! FULL FLOW WORKS LOCALLY!');
  } catch (err) {
    console.error('TEST FAILED:', err.message);
  }
}

runTest();
