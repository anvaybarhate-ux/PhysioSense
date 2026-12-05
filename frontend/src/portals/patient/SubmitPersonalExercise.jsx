import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function SubmitPersonalExercise() {
  const { token } = useAuth();
  const [name, setName] = useState('');
  const [bodyPart, setBodyPart] = useState('');
  const [instructions, setInstructions] = useState('');
  const [demoVideoUrl, setDemoVideoUrl] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setStatus('');

    try {
      const res = await fetch(`${API_BASE_URL}/api/exercises/personal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name,
          body_part: bodyPart,
          instructions,
          demo_video_url: demoVideoUrl
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to submit exercise');

      setStatus(`Submitted "${data.name}" for doctor approval.`);
      setName('');
      setBodyPart('');
      setInstructions('');
      setDemoVideoUrl('');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div style={{ padding: '20px' }}>
      <h3>Submit Personal Exercise</h3>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {status && <p style={{ color: 'green' }}>{status}</p>}
      <form onSubmit={handleSubmit}>
        <div>
          <label>
            Exercise Name:{' '}
            <input type="text" value={name} onChange={e => setName(e.target.value)} required />
          </label>
        </div>
        <div>
          <label>
            Body Part:{' '}
            <input type="text" value={bodyPart} onChange={e => setBodyPart(e.target.value)} required />
          </label>
        </div>
        <div>
          <label>
            Instructions:{' '}
            <textarea value={instructions} onChange={e => setInstructions(e.target.value)} />
          </label>
        </div>
        <div>
          <label>
            Demo Video URL (optional):{' '}
            <input type="text" value={demoVideoUrl} onChange={e => setDemoVideoUrl(e.target.value)} />
          </label>
        </div>
        <button type="submit">Submit for Approval</button>
      </form>
    </div>
  );
}
