import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PlatformStats() {
  const { token } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/admin/stats`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch stats');
        setStats(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, [token]);

  if (loading) return <div>Loading...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;
  if (!stats) return null;

  return (
    <div>
      <h3>Platform Statistics</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', maxWidth: '600px' }}>
        <div style={{ padding: '20px', background: '#f5f5f5', border: '1px solid #ddd', textAlign: 'center' }}>
          <h4>Total Patients</h4>
          <div style={{ fontSize: '2em', fontWeight: 'bold' }}>{stats.patients}</div>
        </div>
        <div style={{ padding: '20px', background: '#f5f5f5', border: '1px solid #ddd', textAlign: 'center' }}>
          <h4>Total Doctors</h4>
          <div style={{ fontSize: '2em', fontWeight: 'bold' }}>{stats.doctors}</div>
        </div>
        <div style={{ padding: '20px', background: '#e3f2fd', border: '1px solid #bbdefb', textAlign: 'center' }}>
          <h4>Sessions (Last 7 Days)</h4>
          <div style={{ fontSize: '2em', fontWeight: 'bold', color: '#1565c0' }}>{stats.sessionsThisWeek}</div>
        </div>
        <div style={{ padding: '20px', background: '#fff3e0', border: '1px solid #ffe0b2', textAlign: 'center' }}>
          <h4>Pending Actions</h4>
          <div style={{ fontSize: '1.2em' }}>
            <span style={{ color: stats.pendingDoctors > 0 ? 'red' : 'inherit' }}>{stats.pendingDoctors} Doctors</span><br/>
            <span style={{ color: stats.pendingExercises > 0 ? 'red' : 'inherit' }}>{stats.pendingExercises} Exercises</span>
          </div>
        </div>
      </div>
    </div>
  );
}
