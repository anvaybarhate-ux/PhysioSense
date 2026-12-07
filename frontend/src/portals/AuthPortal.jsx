import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL } from '../config/api';

export default function AuthPortal({ initialMode = 'login', initialRole = 'patient', onBackToHome = null }) {
  const { login } = useAuth();
  const [mode, setMode] = useState(initialMode); // 'login' or 'register'
  const [errorMsg, setErrorMsg] = useState('');
  
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: initialRole
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
    
    try {
      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'login' ? { email: formData.email, password: formData.password } : formData)
      });
      
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error?.message || 'Request failed');
      }

      if (mode === 'login') {
        login(data.user, data.token);
      } else {
        alert('Registration successful. Please log in.');
        setMode('login');
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div style={{ padding: '20px', maxWidth: '400px', margin: '0 auto' }}>
      <h2>{mode === 'login' ? 'Login' : 'Register'}</h2>
      {errorMsg && <div style={{ color: 'red', border: '1px solid red', padding: '10px', marginBottom: '10px' }}>{errorMsg}</div>}
      
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {mode === 'register' && (
          <>
            <input type="text" placeholder="Name" required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
            <select value={formData.role} onChange={e => setFormData({...formData, role: e.target.value})}>
              <option value="patient">Patient</option>
              <option value="doctor">Doctor</option>
              <option value="caregiver">Caregiver</option>
              <option value="public">Public (Self-Guided)</option>
            </select>
          </>
        )}
        <input type="email" placeholder="Email" required value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} />
        <input type="password" placeholder="Password" required value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} />
        
        <button type="submit">{mode === 'login' ? 'Log In' : 'Register'}</button>
      </form>
      
      <div style={{ marginTop: '15px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'Need an account? Register' : 'Already have an account? Log In'}
        </button>
        {onBackToHome && (
          <button type="button" onClick={onBackToHome}>
            Back to Home
          </button>
        )}
      </div>
    </div>
  );
}
