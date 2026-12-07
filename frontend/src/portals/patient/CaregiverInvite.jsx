import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function CaregiverInvite() {
  const { token } = useAuth();
  const [email, setEmail] = useState('');
  const [links, setLinks] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadLinks = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/patient/caregivers`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) setLinks(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (token) loadLinks();
  }, [token]);

  const handleInvite = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patient/caregivers/invite`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to invite caregiver');
      setMessage(`Invitation sent to ${data.invited_email}.`);
      setEmail('');
      await loadLinks();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRevoke = async (linkId) => {
    setError('');
    setMessage('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patient/caregivers/${linkId}/revoke`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to revoke link');
      setMessage('Caregiver access revoked.');
      await loadLinks();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div style={{ padding: '20px' }}>
      <h3>Caregiver Access</h3>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      <form onSubmit={handleInvite}>
        <label>
          Invite Caregiver by Email:{' '}
          <input
            type="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="caregiver@example.com"
          />
        </label>{' '}
        <button type="submit">Send Invite</button>
      </form>

      <h4>Caregiver Links</h4>
      {links.length === 0 ? (
        <p>No caregivers invited yet.</p>
      ) : (
        <ul>
          {links.map(l => (
            <li key={l._id}>
              {l.caregiver_id?.name ? `${l.caregiver_id.name} (${l.invited_email})` : l.invited_email} —{' '}
              <strong>{l.status}</strong>{' '}
              {l.status !== 'revoked' && (
                <button type="button" onClick={() => handleRevoke(l._id)}>Revoke</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
