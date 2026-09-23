import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PendingDoctors() {
  const { token } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchDoctors();
  }, [token]);

  const fetchDoctors = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/doctors/pending`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch pending doctors');
      setDoctors(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (id) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/doctors/${id}/verify`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error?.message || 'Verification failed');
      }
      setDoctors(doctors.filter(d => d._id !== id));
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) return <div>Loading...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  return (
    <div>
      <h3>Pending Doctor Verifications</h3>
      {doctors.length === 0 ? (
        <p>No doctors are currently pending verification.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {doctors.map(d => (
            <li key={d._id} style={{ marginBottom: '10px', padding: '10px', border: '1px solid #ddd', display: 'flex', justifyContent: 'space-between' }}>
              <div>
                <strong>{d.name}</strong><br />
                <span style={{ fontSize: '0.9em', color: '#555' }}>{d.email}</span><br />
                <span style={{ fontSize: '0.8em', color: '#777' }}>Registered: {new Date(d.createdAt).toLocaleDateString()}</span>
              </div>
              <div>
                <button onClick={() => handleVerify(d._id)} style={{ padding: '5px 10px', background: '#4CAF50', color: 'white', border: 'none', cursor: 'pointer' }}>
                  Verify Doctor
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
