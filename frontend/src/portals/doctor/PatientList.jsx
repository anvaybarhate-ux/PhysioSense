import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PatientList({ onSelectPatient, onStartCall }) {
  const { token } = useAuth();
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/doctor/patients`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch patients');
        setPatients(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    if (token) fetchPatients();
  }, [token]);

  if (loading) return <div>Loading patients...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  return (
    <div>
      <h3>My Active Patients</h3>
      {patients.length === 0 ? (
        <p>You have no active patients. Assign a plan to get started.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {patients.map(p => (
            <li key={p._id} style={{ marginBottom: '10px', padding: '10px', border: '1px solid #ddd' }}>
              <strong>{p.name}</strong> ({p.email})
              <button 
                onClick={() => onSelectPatient(p._id)} 
                style={{ marginLeft: '15px' }}
              >
                View Trends
              </button>
              {onStartCall && (
                <button
                  type="button"
                  onClick={() => onStartCall(p._id)}
                  style={{ marginLeft: '10px' }}
                >
                  Start Video Call
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
