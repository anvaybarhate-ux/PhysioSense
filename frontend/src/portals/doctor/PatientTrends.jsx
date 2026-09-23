import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PatientTrends({ patientId }) {
  const { token } = useAuth();
  
  const [activePlan, setActivePlan] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchTrends = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/doctor/patients/${patientId}/trends`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        
        if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch trends');
        
        setActivePlan(data.activePlan);
        setSessions(data.sessions);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    
    if (token && patientId) fetchTrends();
  }, [token, patientId]);

  if (loading) return <div>Loading patient trends...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  // Very basic adherence calculation: Sessions in last 7 days vs Expected Weekly Frequency
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  
  const sessionsThisWeek = sessions.filter(s => new Date(s.createdAt) > oneWeekAgo);
  
  // Map exact dropdown values to expected weekly sessions
  const freqMap = {
    'daily': 7,
    '6x/week': 6,
    '5x/week': 5,
    '4x/week': 4,
    '3x/week': 3,
    '2x/week': 2,
    '1x/week': 1
  };

  let expectedWeeklySessions = 0;
  if (activePlan && activePlan.items) {
    activePlan.items.forEach(item => {
      expectedWeeklySessions += (freqMap[item.frequency] || 0);
    });
  }

  let adherencePercent = 0;
  if (expectedWeeklySessions > 0) {
    adherencePercent = Math.min(100, Math.round((sessionsThisWeek.length / expectedWeeklySessions) * 100));
  }

  return (
    <div>
      <h3>Patient Trends</h3>
      
      <div style={{ padding: '15px', background: '#eef', border: '1px solid #ccd', marginBottom: '20px' }}>
        <h4 style={{ margin: '0 0 10px 0' }}>Adherence Overview (Past 7 Days)</h4>
        <p><strong>Sessions Completed:</strong> {sessionsThisWeek.length}</p>
        <p><strong>Expected Sessions:</strong> {expectedWeeklySessions || 'Unknown (cannot parse frequency)'}</p>
        <p>
          <strong>Adherence:</strong> 
          <span style={{ 
            color: adherencePercent >= 80 ? 'green' : adherencePercent >= 50 ? 'orange' : 'red',
            marginLeft: '10px',
            fontWeight: 'bold',
            fontSize: '1.2em'
          }}>
            {adherencePercent}%
          </span>
        </p>
      </div>

      <h4>Session History</h4>
      {sessions.length === 0 ? (
        <p>No sessions recorded yet.</p>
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
            {sessions.map(s => (
              <tr key={s._id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '8px 0' }}>{new Date(s.createdAt).toLocaleDateString()} {new Date(s.createdAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</td>
                <td>{s.exercise_id?.name || 'Unknown'}</td>
                <td>{s.reps_completed}</td>
                <td style={{ color: s.form_score < 70 ? 'red' : 'green' }}>{s.form_score}%</td>
                <td style={{ color: s.pain_rating > 5 ? 'red' : 'inherit' }}>{s.pain_rating}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
