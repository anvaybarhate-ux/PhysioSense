import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PlanAssignmentForm({ onSuccess }) {
  const { token } = useAuth();
  
  const [patients, setPatients] = useState([]);
  const [approvedExercises, setApprovedExercises] = useState([]);
  const [injuryProfiles, setInjuryProfiles] = useState({ none: { label: 'None' } });
  
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [items, setItems] = useState([]); // [{ exercise_id, sets, reps, frequency, injury_profile, override_min, override_max }]
  
  const [status, setStatus] = useState(''); // 'submitting', 'success', 'error'
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const loadPatientsAndProfiles = async () => {
      try {
        const [patientsRes, profilesRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/doctor/patients/all`, {
            headers: { 'Authorization': `Bearer ${token}` }
          }),
          fetch(`${API_BASE_URL}/api/doctor/injury-profiles`, {
            headers: { 'Authorization': `Bearer ${token}` }
          })
        ]);
        const patientsData = await patientsRes.json();
        if (patientsRes.ok) setPatients(patientsData);
        if (profilesRes.ok) {
          const profilesData = await profilesRes.json();
          setInjuryProfiles(profilesData);
        }
      } catch (err) {
        console.error(err);
      }
    };
    if (token) loadPatientsAndProfiles();
  }, [token]);

  useEffect(() => {
    const loadExercises = async () => {
      try {
        const url = selectedPatientId
          ? `${API_BASE_URL}/api/exercises/approved?patientId=${selectedPatientId}`
          : `${API_BASE_URL}/api/exercises/approved`;
        const exRes = await fetch(url, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const exData = await exRes.json();
        if (exRes.ok) setApprovedExercises(exData);
      } catch (err) {
        console.error(err);
      }
    };
    if (token) loadExercises();
  }, [token, selectedPatientId]);

  const addExerciseRow = () => {
    setItems([
      ...items,
      { exercise_id: '', sets: 3, reps: 10, frequency: '3x/week', injury_profile: 'none', override_min: '', override_max: '' }
    ]);
  };

  const removeExerciseRow = (index) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const updateItem = (index, field, value) => {
    const newItems = [...items];
    newItems[index][field] = value;
    setItems(newItems);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedPatientId) return setErrorMsg('Please select a patient.');
    if (items.length === 0) return setErrorMsg('Please add at least one exercise.');
    if (items.some(i => !i.exercise_id)) return setErrorMsg('Please select an exercise for all rows.');

    setStatus('submitting');

    const payloadItems = items.map(i => {
      const entry = {
        exercise_id: i.exercise_id,
        sets: i.sets,
        reps: i.reps,
        frequency: i.frequency,
        injury_profile: i.injury_profile || 'none'
      };
      if (i.override_min !== '' || i.override_max !== '') {
        entry.limit_overrides = {};
        if (i.override_min !== '') entry.limit_overrides.safe_min = Number(i.override_min);
        if (i.override_max !== '') entry.limit_overrides.safe_max = Number(i.override_max);
      }
      return entry;
    });

    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/patients/${selectedPatientId}/plan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ items: payloadItems })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to create plan');

      setStatus('success');
      setTimeout(() => {
        onSuccess();
      }, 1500);
    } catch (err) {
      setErrorMsg(err.message);
      setStatus('error');
    }
  };

  return (
    <div>
      <h3>Assign New Plan</h3>
      <p style={{ fontSize: '0.9em', color: '#555' }}>
        Note: Assigning a new plan will replace any existing active plan between you and this patient.
      </p>

      {status === 'success' ? (
        <div style={{ color: 'green', padding: '10px', border: '1px solid green', background: '#e8f5e9' }}>
          Plan successfully assigned!
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px', maxWidth: '600px' }}>
          {errorMsg && <div style={{ color: 'red', border: '1px solid red', padding: '10px' }}>{errorMsg}</div>}
          
          <div>
            <label><strong>Patient:</strong></label><br />
            <select value={selectedPatientId} onChange={(e) => setSelectedPatientId(e.target.value)} required style={{ width: '100%', padding: '5px' }}>
              <option value="">-- Select Patient --</option>
              {patients.map(p => (
                <option key={p._id} value={p._id}>{p.name} ({p.email})</option>
              ))}
            </select>
          </div>

          <div>
            <label><strong>Exercises:</strong></label>
            {items.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '10px', padding: '10px', border: '1px dashed #ccc' }}>
                <select 
                  value={item.exercise_id} 
                  onChange={(e) => updateItem(idx, 'exercise_id', e.target.value)}
                  required
                >
                  <option value="">- Select Exercise -</option>
                  {approvedExercises.map(ex => (
                    <option key={ex._id} value={ex._id}>
                      {ex.name}{ex.source === 'patient_submitted' ? ' (Personal)' : ''}
                    </option>
                  ))}
                </select>
                
                <label>Sets: <input type="number" min="1" value={item.sets} onChange={(e) => updateItem(idx, 'sets', Number(e.target.value))} style={{ width: '50px' }} /></label>
                <label>Reps: <input type="number" min="1" value={item.reps} onChange={(e) => updateItem(idx, 'reps', Number(e.target.value))} style={{ width: '50px' }} /></label>
                <label>Freq: 
                  <select value={item.frequency} onChange={(e) => updateItem(idx, 'frequency', e.target.value)} style={{ width: '90px' }}>
                    <option value="daily">Daily</option>
                    <option value="1x/week">1x/week</option>
                    <option value="2x/week">2x/week</option>
                    <option value="3x/week">3x/week</option>
                    <option value="4x/week">4x/week</option>
                    <option value="5x/week">5x/week</option>
                    <option value="6x/week">6x/week</option>
                  </select>
                </label>
                
                <label>Injury Profile: 
                  <select value={item.injury_profile || 'none'} onChange={(e) => updateItem(idx, 'injury_profile', e.target.value)}>
                    {Object.entries(injuryProfiles).map(([key, prof]) => (
                      <option key={key} value={key}>{prof.label || key}</option>
                    ))}
                  </select>
                </label>

                <label>Min°: <input type="number" placeholder="auto" value={item.override_min} onChange={(e) => updateItem(idx, 'override_min', e.target.value)} style={{ width: '55px' }} /></label>
                <label>Max°: <input type="number" placeholder="auto" value={item.override_max} onChange={(e) => updateItem(idx, 'override_max', e.target.value)} style={{ width: '55px' }} /></label>

                <button type="button" onClick={() => removeExerciseRow(idx)} style={{ color: 'red' }}>X</button>
              </div>
            ))}
            <button type="button" onClick={addExerciseRow}>+ Add Exercise</button>
          </div>

          <button type="submit" disabled={status === 'submitting'} style={{ padding: '10px', marginTop: '10px' }}>
            {status === 'submitting' ? 'Saving...' : 'Assign Plan'}
          </button>
        </form>
      )}
    </div>
  );
}
