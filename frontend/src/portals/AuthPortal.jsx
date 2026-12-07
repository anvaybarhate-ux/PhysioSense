/*
From Uiverse.io by Spacious74 - https://uiverse.io/Spacious74/selfish-dragon-64
MIT License, Copyright (c) Spacious74 (VishalS)
Adapted to JSX and PhysioSense theme (scoped under .phy-auth-*).
*/
import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL } from '../config/api';
import physioLogo from '../assets/physiosense-logo.svg';

const AUTH_CSS = `
.phy-auth-wrap {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: radial-gradient(circle at 50% 0%, #ffffff 0%, #f6f4ee 68%);
}

.phy-auth-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 20px;
  font-family: 'Source Serif 4', ui-serif, Georgia, serif;
  font-size: 26px;
  font-weight: 500;
  color: #183024;
}

.phy-auth-brand-tile {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: #2e7d5b;
  display: grid;
  place-items: center;
  padding: 6px;
}

.phy-auth-brand-tile img {
  width: 100%;
  height: 100%;
  display: block;
}

.phy-auth-container {
  border: 1px solid rgba(24, 48, 36, 0.16);
  padding: 28px;
  border-radius: 20px;
  background-color: #ffffff;
  box-shadow: 0 20px 44px -20px rgba(24, 48, 36, 0.25);
  width: 100%;
  max-width: 380px;
}

.phy-auth-container .phy-auth-heading {
  font-family: 'Source Serif 4', ui-serif, Georgia, serif;
  font-size: 1.55rem;
  margin-bottom: 20px;
  font-weight: 500;
  color: #183024;
}

.phy-auth-form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.phy-auth-input-field {
  position: relative;
}

.phy-auth-input-field label {
  position: absolute;
  color: #5b6a61;
  pointer-events: none;
  background-color: transparent;
  left: 14px;
  top: 0;
  transform: translateY(0.68rem);
  transition: all 0.25s ease;
  font-size: 0.95rem;
}

.phy-auth-input-field input,
.phy-auth-input-field select {
  padding: 11px 14px;
  font-size: 0.98rem;
  border-radius: 10px;
  border: 1px solid rgba(24, 48, 36, 0.24);
  letter-spacing: 0.2px;
  width: 100%;
  background: #ffffff;
  color: #183024;
}

.phy-auth-input-field input:focus,
.phy-auth-input-field input:valid,
.phy-auth-input-field select:focus {
  outline: none;
  border: 1.5px solid #2e7d5b;
}

.phy-auth-input-field input:focus ~ label,
.phy-auth-input-field input:valid ~ label {
  transform: translateY(-52%) translateX(-6px) scale(0.82);
  background-color: #ffffff;
  padding: 0 6px;
  color: #2e7d5b;
  font-weight: 600;
  border-radius: 100px;
}

.phy-auth-btn-container {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.phy-auth-btn {
  padding: 11px 22px;
  font-size: 0.92rem;
  text-transform: uppercase;
  letter-spacing: 1.6px;
  border-radius: 10px;
  border: 1px solid #236146;
  background: linear-gradient(135deg, #2e7d5b, #236146);
  color: #ffffff;
  font-weight: 700;
  transition: all 0.2s ease;
  box-shadow: 0 8px 18px -8px rgba(46, 125, 91, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.phy-auth-btn:hover {
  background: linear-gradient(135deg, #236146, #183024);
  transform: translateY(-1px);
  color: #ffffff;
}

.phy-auth-btn:active {
  transform: scale(0.99);
}

.phy-auth-acc-text {
  font-size: 0.88rem;
  color: #3e4f45;
}

.phy-auth-link-btn {
  background: transparent;
  border: none;
  padding: 2px 4px;
  color: #2e7d5b;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;
}

.phy-auth-error {
  color: #991b1b;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 14px;
  font-size: 0.9rem;
}
`;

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

  const handleSubmit = async e => {
    e.preventDefault();
    setErrorMsg('');

    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';

    try {
      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'login'
            ? { email: formData.email, password: formData.password }
            : formData
        )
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
    <div className="phy-auth-wrap">
      <style>{AUTH_CSS}</style>
      <div className="phy-auth-brand">
        <span className="phy-auth-brand-tile" aria-hidden="true">
          <img src={physioLogo} alt="" />
        </span>
        PhysioSense
      </div>

      <div className="phy-auth-container">
        <div className="phy-auth-heading">
          {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
        </div>
        {errorMsg && <div className="phy-auth-error">{errorMsg}</div>}

        <form className="phy-auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="phy-auth-input-field">
                <input
                  required
                  autoComplete="name"
                  type="text"
                  id="phy-username"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                />
                <label htmlFor="phy-username">Full Name</label>
              </div>
              <div className="phy-auth-input-field">
                <select
                  aria-label="Account Role"
                  value={formData.role}
                  onChange={e => setFormData({ ...formData, role: e.target.value })}
                >
                  <option value="patient">Patient</option>
                  <option value="doctor">Doctor</option>
                  <option value="caregiver">Caregiver</option>
                  <option value="public">Public (Self-Guided)</option>
                </select>
              </div>
            </>
          )}

          <div className="phy-auth-input-field">
            <input
              required
              autoComplete="email"
              type="email"
              id="phy-email"
              value={formData.email}
              onChange={e => setFormData({ ...formData, email: e.target.value })}
            />
            <label htmlFor="phy-email">Email</label>
          </div>

          <div className="phy-auth-input-field">
            <input
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              type="password"
              id="phy-password"
              value={formData.password}
              onChange={e => setFormData({ ...formData, password: e.target.value })}
            />
            <label htmlFor="phy-password">Password</label>
          </div>

          <div className="phy-auth-btn-container">
            <button type="submit" className="phy-auth-btn">
              {mode === 'login' ? 'Submit' : 'Register'}
            </button>
            <div className="phy-auth-acc-text">
              {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
              <button
                type="button"
                className="phy-auth-link-btn"
                onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
              >
                {mode === 'login' ? 'Create Account' : 'Log In'}
              </button>
            </div>
          </div>
        </form>

        {onBackToHome && (
          <div style={{ marginTop: '16px', textAlign: 'center' }}>
            <button type="button" className="phy-auth-link-btn" onClick={onBackToHome}>
              Back to Home
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
