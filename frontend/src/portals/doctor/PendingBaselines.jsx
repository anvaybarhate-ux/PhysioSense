import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PendingBaselines() {
  const { token } = useAuth();
  const [baselines, setBaselines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reasons, setReasons] = useState({});

  const fetchPending = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/baselines/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch pending baselines');
      setBaselines(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchPending();
  }, [token]);

  const handleApprove = async (id) => {
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/baselines/${id}/approve`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to approve baseline');
      setMessage('Baseline approved.');
      setBaselines(prev => prev.filter(b => b._id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReject = async (id) => {
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/baselines/${id}/reject`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ reason: reasons[id] || '' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to reject baseline');
      setMessage('Baseline rejected.');
      setBaselines(prev => prev.filter(b => b._id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <div>Loading pending baselines...</div>;

  return (
    <div>
      <h3>Pending Calibration Baselines</h3>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      {baselines.length === 0 ? (
        <p>No pending calibration baselines from your patients.</p>
      ) : (
        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #ccc' }}>
              <th>Patient</th>
              <th>Exercise</th>
              <th>Reps</th>
              <th>ROM Min / Max</th>
              <th>ROM Mean ± SD</th>
              <th>Velocity (deg/s)</th>
              <th>Rep Duration (s)</th>
              <th>CV</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {baselines.map(b => (
              <tr key={b._id} style={{ borderBottom: '1px solid #eee' }}>
                <td>{b.patient_id?.name} ({b.patient_id?.email})</td>
                <td>{b.exercise_id?.name}</td>
                <td>{b.n_reps}</td>
                <td>{b.rom_min}° – {b.rom_max}°</td>
                <td>{b.rom_mean}° ± {b.rom_sd}°</td>
                <td>{b.mean_velocity}</td>
                <td>{b.mean_rep_duration_s}s</td>
                <td>{b.consistency_cv}</td>
                <td>
                  <button type="button" onClick={() => handleApprove(b._id)}>Approve</button>{' '}
                  <input
                    type="text"
                    placeholder="Reject reason (optional)"
                    value={reasons[b._id] || ''}
                    onChange={e => setReasons(prev => ({ ...prev, [b._id]: e.target.value }))}
                  />{' '}
                  <button type="button" onClick={() => handleReject(b._id)}>Reject</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

