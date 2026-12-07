import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';
import PatientList from './PatientList';
import PatientTrends from './PatientTrends';
import PlanAssignmentForm from './PlanAssignmentForm';
import PendingPersonalExercises from './PendingPersonalExercises';
import PendingBaselines from './PendingBaselines';
import VideoCallRoom from '../shared/VideoCallRoom';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function DoctorDashboard() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState('patients'); // 'patients', 'trends', 'assign', 'pending_exercises', 'pending_baselines', 'alerts'
  const [selectedPatientId, setSelectedPatientId] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [activeCallRoom, setActiveCallRoom] = useState(null);
  const [callError, setCallError] = useState('');

  const loadAlerts = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/alerts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setAlerts(await res.json());
    } catch (err) {
      console.error('Failed to load alerts', err);
    }
  };

  useEffect(() => {
    if (token) loadAlerts();
  }, [token]);

  const handleAcknowledgeAlert = async (alertId) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/alerts/${alertId}/acknowledge`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setAlerts(prev => prev.filter(a => a._id !== alertId));
      }
    } catch (err) {
      console.error('Failed to acknowledge alert', err);
    }
  };

  const handleStartCall = async (patientId) => {
    setCallError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/calls/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ patient_id: patientId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to start call');
      setActiveCallRoom(data);
    } catch (err) {
      setCallError(err.message);
    }
  };

  const handleSelectPatientForTrends = (patientId) => {
    setSelectedPatientId(patientId);
    setActiveTab('trends');
  };

  return (
    <div style={{ padding: '20px' }}>
      <h2>Doctor Dashboard</h2>
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
        <button 
          onClick={() => setActiveTab('patients')}
          style={{ fontWeight: activeTab === 'patients' ? 'bold' : 'normal' }}
        >
          My Patients
        </button>
        <button 
          onClick={() => setActiveTab('assign')}
          style={{ fontWeight: activeTab === 'assign' ? 'bold' : 'normal' }}
        >
          Assign New Plan
        </button>
        <button 
          onClick={() => setActiveTab('pending_exercises')}
          style={{ fontWeight: activeTab === 'pending_exercises' ? 'bold' : 'normal' }}
        >
          Pending Personal Exercises
        </button>
        <button 
          onClick={() => setActiveTab('pending_baselines')}
          style={{ fontWeight: activeTab === 'pending_baselines' ? 'bold' : 'normal' }}
        >
          Pending Baselines
        </button>
        <button 
          onClick={() => setActiveTab('alerts')}
          style={{ fontWeight: activeTab === 'alerts' ? 'bold' : 'normal' }}
        >
          Alerts ({alerts.length})
        </button>
        {selectedPatientId && (
          <button 
            onClick={() => setActiveTab('trends')}
            style={{ fontWeight: activeTab === 'trends' ? 'bold' : 'normal' }}
          >
            Patient Trends
          </button>
        )}
      </div>

      {callError && <p style={{ color: 'red' }}>Call Error: {callError}</p>}
      {activeCallRoom ? (
        <VideoCallRoom room={activeCallRoom} onLeave={() => setActiveCallRoom(null)} />
      ) : (
        <div style={{ border: '1px solid #ccc', padding: '20px' }}>
          {activeTab === 'patients' && (
            <PatientList onSelectPatient={handleSelectPatientForTrends} onStartCall={handleStartCall} />
          )}
          {activeTab === 'assign' && (
            <PlanAssignmentForm onSuccess={() => setActiveTab('patients')} />
          )}
          {activeTab === 'pending_exercises' && (
            <PendingPersonalExercises />
          )}
          {activeTab === 'pending_baselines' && (
            <PendingBaselines />
          )}
          {activeTab === 'alerts' && (
            <div>
              <h3>Open Divergence Alerts</h3>
              <p>Decision support flags only — not clinical diagnoses.</p>
              {alerts.length === 0 ? (
                <p>No open alerts.</p>
              ) : (
                <ul>
                  {alerts.map(a => (
                    <li key={a._id} style={{ marginBottom: '10px', border: '1px solid #ccc', padding: '10px' }}>
                      <strong>{a.patient_id?.name || 'Patient'}</strong> ({a.exercise_id?.name || 'Exercise'}) —{' '}
                      {a.details?.message || a.type}{' '}
                      <button type="button" onClick={() => handleAcknowledgeAlert(a._id)}>Acknowledge</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {activeTab === 'trends' && selectedPatientId && (
            <PatientTrends patientId={selectedPatientId} />
          )}
        </div>
      )}
    </div>
  );
}
