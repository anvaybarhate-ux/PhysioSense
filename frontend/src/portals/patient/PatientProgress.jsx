import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PatientProgress() {
  const { token } = useAuth();
  const [progress, setProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadProgress = async () => {
      setLoading(true);
      setError('');
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const res = await fetch(`${API_BASE_URL}/api/patient/progress?tz=${encodeURIComponent(tz)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || 'Failed to load progress');
        setProgress(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    if (token) loadProgress();
  }, [token]);

  if (loading) return <div style={{ padding: '20px' }}>Loading progress...</div>;
  if (error) return <div style={{ padding: '20px', color: 'red' }}>Error: {error}</div>;
  if (!progress) return null;

  return (
    <div style={{ padding: '20px' }}>
      <h3>My Progress</h3>
      <p><strong>Current Streak:</strong> {progress.current_streak} day(s)</p>
      <p><strong>Longest Streak:</strong> {progress.longest_streak} day(s)</p>
      <p><strong>Total Sessions:</strong> {progress.total_sessions}</p>

      {progress.next_badge_hint && (
        <p><strong>Next Badge:</strong> {progress.next_badge_hint.hint}</p>
      )}

      <h4>Earned Badges ({progress.badges?.length || 0})</h4>
      {!progress.badges || progress.badges.length === 0 ? (
        <p>No badges earned yet. Complete your first session to earn one!</p>
      ) : (
        <ul>
          {progress.badges.map(b => (
            <li key={b.code}>
              <strong>{b.name}</strong> — {b.description} (Earned {new Date(b.awarded_at).toLocaleDateString()})
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
