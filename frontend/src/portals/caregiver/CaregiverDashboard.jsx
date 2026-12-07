import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function CaregiverDashboard() {
  const { token } = useAuth();
  const [invitations, setInvitations] = useState([]);
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [invRes, patRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/caregiver/invitations`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE_URL}/api/caregiver/patients`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);
      const invData = await invRes.json();
      const patData = await patRes.json();
      if (!invRes.ok) throw new Error(invData.error?.message || 'Failed to load invitations');
      if (!patRes.ok) throw new Error(patData.error?.message || 'Failed to load patients');
      setInvitations(invData);
      setPatients(patData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadAll();
  }, [token]);

  const handleAccept = async (linkId) => {
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/caregiver/invitations/${linkId}/accept`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to accept invitation');
      setMessage('Invitation accepted.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelectPatient = async (patientId) => {
    setSelectedPatientId(patientId);
    setSummary(null);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/caregiver/patients/${patientId}/summary`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to load patient summary');
      setSummary(data);
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <div style={{ padding: '20px' }}>Loading caregiver dashboard...</div>;

  return (
    <div style={{ padding: '20px' }}>
      <h2>Caregiver Dashboard (Read-Only)</h2>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      <h3>Pending Invitations</h3>
      {invitations.length === 0 ? (
        <p>No pending invitations.</p>
      ) : (
        <ul>
          {invitations.map(inv => (
            <li key={inv._id}>
              {inv.patient_id?.name} ({inv.patient_id?.email}){' '}
              <button type="button" onClick={() => handleAccept(inv._id)}>Accept</button>
            </li>
          ))}
        </ul>
      )}

      <h3>My Linked Patients</h3>
      {patients.length === 0 ? (
        <p>No approved patients yet.</p>
      ) : (
        <ul>
          {patients.map(p => (
            <li key={p._id}>
              {p.name} ({p.email}){' '}
              <button type="button" onClick={() => handleSelectPatient(p._id)}>View Summary</button>
            </li>
          ))}
        </ul>
      )}

      {selectedPatientId && summary && (
        <div style={{ border: '1px solid #ccc', padding: '15px', marginTop: '20px' }}>
          <h3>Summary for {summary.patient?.name}</h3>
          {summary.missed_session_alert && (
            <p style={{ color: 'red', fontWeight: 'bold' }}>Alert: {summary.missed_session_alert}</p>
          )}
          <p><strong>7-Day Adherence:</strong> {summary.adherence}%</p>
          <p>
            <strong>Streak:</strong> {summary.streak?.current_streak} day(s) current |{' '}
            {summary.streak?.longest_streak} day(s) longest | {summary.streak?.total_sessions} total sessions
          </p>

          <h4>Plan Overview</h4>
          {summary.plan_overview?.length === 0 ? (
            <p>No active plan.</p>
          ) : (
            <ul>
              {summary.plan_overview.map((item, idx) => (
                <li key={idx}>
                  {item.exercise_name} — {item.sets} sets x {item.reps} reps ({item.frequency})
                </li>
              ))}
            </ul>
          )}

          <h4>Recent Sessions</h4>
          {summary.recent_sessions?.length === 0 ? (
            <p>No recent sessions.</p>
          ) : (
            <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #ccc' }}>
                  <th>Date</th>
                  <th>Exercise</th>
                  <th>Reps</th>
                  <th>Form Score</th>
                  <th>Pain (0-10)</th>
                </tr>
              </thead>
              <tbody>
                {summary.recent_sessions.map(s => (
                  <tr key={s._id} style={{ borderBottom: '1px solid #eee' }}>
                    <td>{new Date(s.date).toLocaleDateString()}</td>
                    <td>{s.exercise_name}</td>
                    <td>{s.reps_completed}</td>
                    <td>{s.form_score}%</td>
                    <td>{s.pain_rating}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
