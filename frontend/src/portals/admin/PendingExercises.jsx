import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PendingExercises() {
  const { token } = useAuth();
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchExercises();
  }, [token]);

  const fetchExercises = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/exercises/pending`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch pending exercises');
      setExercises(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/exercises/${id}/approve`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Approval failed');
      }
      setExercises(exercises.filter(e => e._id !== id));
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) return <div>Loading...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  return (
    <div>
      <h3>Pending Library Exercises</h3>
      <p style={{ fontSize: '0.9em', color: '#555' }}>
        Note: This view only shows exercises submitted to the global library. Personal patient exercises are approved by their respective doctors.
      </p>
      
      {exercises.length === 0 ? (
        <p>No library exercises are currently pending approval.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {exercises.map(e => (
            <li key={e._id} style={{ marginBottom: '10px', padding: '10px', border: '1px solid #ddd', display: 'flex', justifyContent: 'space-between' }}>
              <div>
                <strong>{e.name}</strong> ({e.body_part})<br />
                <span style={{ fontSize: '0.9em', color: '#555' }}>{e.instructions}</span>
              </div>
              <div>
                <button onClick={() => handleApprove(e._id)} style={{ padding: '5px 10px', background: '#4CAF50', color: 'white', border: 'none', cursor: 'pointer' }}>
                  Approve for Library
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
