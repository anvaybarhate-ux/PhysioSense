import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

const JOINT_PRESETS = {
  elbow: { left: [11, 13, 15], right: [12, 14, 16] },
  knee: { left: [23, 25, 27], right: [24, 26, 28] },
  shoulder: { left: [23, 11, 13], right: [24, 12, 14] },
  hip: { left: [11, 23, 25], right: [12, 24, 26] }
};

export default function PendingPersonalExercises() {
  const { token } = useAuth();
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [formState, setFormState] = useState({});

  const fetchPending = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/exercises/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch pending personal exercises');
      setExercises(data);

      const initial = {};
      data.forEach(ex => {
        initial[ex._id] = {
          joint_preset: 'elbow',
          side: 'right',
          safe_min: '30',
          phase_low_threshold: '45',
          phase_high_threshold: '135',
          safe_max: '150',
          demo_video_url: ex.demo_video_url || '',
          reason: ''
        };
      });
      setFormState(initial);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchPending();
  }, [token]);

  const updateField = (id, field, value) => {
    setFormState(prev => ({
      ...prev,
      [id]: { ...prev[id], [field]: value }
    }));
  };

  const handleApprove = async (id) => {
    setError('');
    setMessage('');
    const cfg = formState[id];
    const tracking_config = {
      joint_preset: cfg.joint_preset,
      side: cfg.side,
      landmark_triplet: JOINT_PRESETS[cfg.joint_preset][cfg.side],
      safe_min: Number(cfg.safe_min),
      phase_low_threshold: Number(cfg.phase_low_threshold),
      phase_high_threshold: Number(cfg.phase_high_threshold),
      safe_max: Number(cfg.safe_max)
    };

    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/exercises/${id}/approve`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          tracking_config,
          demo_video_url: cfg.demo_video_url
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to approve exercise');
      setMessage(`Approved "${data.name}".`);
      setExercises(prev => prev.filter(ex => ex._id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReject = async (id) => {
    setError('');
    setMessage('');
    const reason = formState[id]?.reason || '';
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/exercises/${id}/reject`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ reason })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to reject exercise');
      setMessage(`Rejected "${data.name}".`);
      setExercises(prev => prev.filter(ex => ex._id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <div>Loading pending personal exercises...</div>;

  return (
    <div>
      <h3>Pending Personal Exercises</h3>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      {exercises.length === 0 ? (
        <p>No pending personal exercises from your patients.</p>
      ) : (
        exercises.map(ex => {
          const state = formState[ex._id] || {};
          return (
            <div key={ex._id} style={{ border: '1px solid #999', padding: '12px', marginBottom: '12px' }}>
              <p><strong>Name:</strong> {ex.name}</p>
              <p><strong>Body Part:</strong> {ex.body_part}</p>
              <p><strong>Patient:</strong> {ex.submitted_by_patient_id?.name} ({ex.submitted_by_patient_id?.email})</p>
              <p><strong>Instructions:</strong> {ex.instructions || 'None'}</p>

              <div>
                <h4>Approve (Configure Tracking)</h4>
                <label>
                  Joint Preset:{' '}
                  <select
                    value={state.joint_preset}
                    onChange={e => updateField(ex._id, 'joint_preset', e.target.value)}
                  >
                    <option value="elbow">Elbow</option>
                    <option value="knee">Knee</option>
                    <option value="shoulder">Shoulder</option>
                    <option value="hip">Hip</option>
                  </select>
                </label>{' '}
                <label>
                  Side:{' '}
                  <select
                    value={state.side}
                    onChange={e => updateField(ex._id, 'side', e.target.value)}
                  >
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                  </select>
                </label>
                <span> ({(JOINT_PRESETS[state.joint_preset]?.[state.side] || []).join(', ')})</span>
                <br />
                <label>
                  Safe Min:{' '}
                  <input
                    type="number"
                    value={state.safe_min}
                    onChange={e => updateField(ex._id, 'safe_min', e.target.value)}
                  />
                </label>{' '}
                <label>
                  Phase Low Threshold:{' '}
                  <input
                    type="number"
                    value={state.phase_low_threshold}
                    onChange={e => updateField(ex._id, 'phase_low_threshold', e.target.value)}
                  />
                </label>{' '}
                <label>
                  Phase High Threshold:{' '}
                  <input
                    type="number"
                    value={state.phase_high_threshold}
                    onChange={e => updateField(ex._id, 'phase_high_threshold', e.target.value)}
                  />
                </label>{' '}
                <label>
                  Safe Max:{' '}
                  <input
                    type="number"
                    value={state.safe_max}
                    onChange={e => updateField(ex._id, 'safe_max', e.target.value)}
                  />
                </label>
                <br />
                <label>
                  Demo Video URL (optional):{' '}
                  <input
                    type="text"
                    value={state.demo_video_url}
                    onChange={e => updateField(ex._id, 'demo_video_url', e.target.value)}
                  />
                </label>
                <br />
                <button type="button" onClick={() => handleApprove(ex._id)}>Approve</button>
              </div>

              <hr />

              <div>
                <h4>Reject</h4>
                <label>
                  Reason:{' '}
                  <input
                    type="text"
                    value={state.reason}
                    onChange={e => updateField(ex._id, 'reason', e.target.value)}
                    placeholder="Reason for rejection"
                  />
                </label>{' '}
                <button type="button" onClick={() => handleReject(ex._id)}>Reject</button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
