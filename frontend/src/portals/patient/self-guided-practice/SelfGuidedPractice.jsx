import React, { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { API_BASE_URL } from '../../../config/api';
import CameraView from '../CameraView';

export default function SelfGuidedPractice() {
  const { token } = useAuth();
  const [exercises, setExercises] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [exRes, histRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/exercises/approved`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${API_BASE_URL}/api/sessions/self-guided`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);
      const exData = await exRes.json();
      const histData = await histRes.json();
      if (!exRes.ok) throw new Error(exData.error?.message || 'Failed to load exercise library');
      setExercises(exData);
      if (histRes.ok) setHistory(histData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadData();
  }, [token]);

  if (selectedExercise) {
    return (
      <div style={{ padding: '20px' }}>
        <p style={{ border: '1px solid #999', padding: '8px', background: '#fff8e1' }}>
          General exercise guidance, not medical advice. Stop if you feel pain.
        </p>
        <button
          type="button"
          onClick={() => {
            setSelectedExercise(null);
            loadData();
          }}
        >
          Back to Self-Guided Library
        </button>
        <CameraView selfGuidedExercise={selectedExercise} />
      </div>
    );
  }

  // Group approved library exercises by body_part
  const grouped = exercises.reduce((acc, ex) => {
    const part = ex.body_part || 'other';
    if (!acc[part]) acc[part] = [];
    acc[part].push(ex);
    return acc;
  }, {});

  return (
    <div style={{ padding: '20px' }}>
      <h2>Self-Guided Exercise Library</h2>
      <p style={{ border: '1px solid #999', padding: '8px', background: '#fff8e1' }}>
        General exercise guidance, not medical advice. Stop if you feel pain.
      </p>

      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {loading ? (
        <p>Loading exercises...</p>
      ) : Object.keys(grouped).length === 0 ? (
        <p>No approved library exercises available.</p>
      ) : (
        Object.entries(grouped).map(([bodyPart, list]) => (
          <div key={bodyPart} style={{ marginBottom: '20px' }}>
            <h3 style={{ textTransform: 'capitalize' }}>{bodyPart}</h3>
            <ul>
              {list.map(ex => (
                <li key={ex._id} style={{ marginBottom: '8px' }}>
                  <strong>{ex.name}</strong> — {ex.instructions || 'No instructions'}
                  {ex.demo_video_url && (
                    <>
                      {' '}
                      <a href={ex.demo_video_url} target="_blank" rel="noreferrer">Demo Video</a>
                    </>
                  )}
                  {' '}
                  <button type="button" onClick={() => setSelectedExercise(ex)}>Practice</button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      <h3>Self-Guided Session History</h3>
      {history.length === 0 ? (
        <p>No self-guided sessions recorded yet.</p>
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
            {history.map(s => (
              <tr key={s._id} style={{ borderBottom: '1px solid #eee' }}>
                <td>{new Date(s.createdAt).toLocaleDateString()}</td>
                <td>{s.exercise_id?.name || 'Exercise'}</td>
                <td>{s.reps_completed}</td>
                <td>{s.form_score}%</td>
                <td>{s.pain_rating}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
